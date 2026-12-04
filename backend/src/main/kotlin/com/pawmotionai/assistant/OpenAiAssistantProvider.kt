package com.pawmotionai.assistant

import com.pawmotionai.shared.OpenAiModelSupport
import org.slf4j.LoggerFactory
import tools.jackson.databind.ObjectMapper
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/**
 * OpenAI chat-completions provider. Replies are requested as JSON so action proposals keep the exact payload shape
 * the confirmation flow expects. Any transport or contract failure bubbles up so the delegating provider can fall
 * back to the deterministic local assistant (D-009).
 */
class OpenAiAssistantProvider(
    private val apiKey: String,
    private val model: String,
    baseUrl: String,
    timeoutMs: Long,
    private val mapper: ObjectMapper,
) : AssistantProviderPort {

    private val log = LoggerFactory.getLogger(OpenAiAssistantProvider::class.java)
    private val endpoint = URI.create("${baseUrl.trimEnd('/')}/v1/chat/completions")
    private val http: HttpClient = HttpClient.newBuilder().connectTimeout(Duration.ofMillis(timeoutMs)).build()
    private val timeout = Duration.ofMillis(timeoutMs * 2)

    override fun reply(context: AssistantContext): AssistantReply {
        val messages = mutableListOf(mapOf("role" to "system", "content" to systemPrompt(context)))
        context.history.takeLast(12).forEach { turn ->
            val role = when (turn.role.uppercase()) {
                "USER" -> "user"
                "ASSISTANT" -> "assistant"
                else -> null
            }
            role?.let { messages += mapOf("role" to it, "content" to turn.content.take(1200)) }
        }
        messages += mapOf("role" to "user", "content" to context.message)
        // Reasoning families reject sampling parameters outright — omit them when the model is known,
        // and strip whatever the API still rejects on 400 so unknown/future model names never break the chat.
        val reasoning = !OpenAiModelSupport.supportsSamplingParameters(model)
        val payload = mutableMapOf<String, Any>(
            "model" to model,
            "response_format" to mapOf("type" to "json_object"),
            // Reasoning tokens count against this budget — reasoning models need a much larger cap.
            "max_completion_tokens" to (if (reasoning) 2000 else 500),
            "messages" to messages,
        )
        if (!reasoning) payload["temperature"] = 0.7
        var response = send(payload)
        var retries = 0
        while (response.statusCode() == 400 && retries < 3) {
            val rejected = OpenAiModelSupport.unsupportedDroppableParameter(response.body(), mapper) ?: break
            if (payload.remove(rejected) == null) break
            // A model that rejects sampling parameters is a reasoning model: its hidden reasoning tokens
            // count against the completion budget, which the chat-sized cap would exhaust before any reply.
            if (rejected == "temperature" || rejected == "top_p") {
                payload["max_completion_tokens"] = 2000
            }
            retries++
            log.info("openai model {} rejected parameter {}, retrying without it", model, rejected)
            response = send(payload)
        }
        if (response.statusCode() !in 200..299) {
            throw AssistantProviderException(
                "OpenAI returned HTTP ${response.statusCode()}: ${response.body().take(MAX_ERROR_BODY_CHARS)}")
        }
        // Refusals and content-filtered completions carry JSON null content; NullNode.asString() would
        // silently yield the literal "null", so only a textual non-blank content is a real reply.
        val contentNode = mapper.readTree(response.body())["choices"]?.get(0)?.get("message")?.get("content")
        val content = contentNode?.takeIf { it.isTextual }?.asString()?.takeIf { it.isNotBlank() }
            ?: throw AssistantProviderException("OpenAI response had no message content")
        return parseReply(content, context)
    }

    private fun send(payload: Map<String, Any>): HttpResponse<String> {
        val request = HttpRequest.newBuilder(endpoint)
            .header("Authorization", "Bearer $apiKey")
            .header("Content-Type", "application/json")
            .timeout(timeout)
            .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(payload))).build()
        return http.send(request, HttpResponse.BodyHandlers.ofString())
    }

    private fun systemPrompt(context: AssistantContext): String {
        val offers = context.offers.joinToString("\n") {
            "- ${it.serviceId}: ${it.serviceName} at ${it.partnerName}, price cents ${it.priceCents}"
        }.ifBlank { "- none available" }
        return """
            You are the PETLIFE assistant, helping pet owners inside the app. Reply in the same language as the user.
            Be warm, specific and concise (max 3 sentences). Use the conversation history to answer follow-ups
            instead of repeating generic advice. Never claim you already executed anything: actions are proposals
            the owner must confirm in the app.
            Context: today is ${context.today}; pet: ${context.petName ?: "unknown"} (${context.species ?: "unknown species"}).
            Bookable services:
            $offers
            Answer strictly as a JSON object: {"text": string, "action": null | action}.
            Use an action only when the user clearly wants it:
            - BOOKING: {"type":"BOOKING","serviceId":"<uuid from the list above>","startsAt":"<ISO-8601 instant, future>"}
            - REMINDER: {"type":"REMINDER","recordType":"VACCINE"|"DEWORMING"|"VET_VISIT"|"MEDICATION","name":"<=120 chars","dueOn":"YYYY-MM-DD"}
            - CAPTION: {"type":"CAPTION","caption":"post caption with pet personality"}
            - PLAYDATE: {"type":"PLAYDATE","message":"short invite"}
            Otherwise "action" must be null.
        """.trimIndent()
    }

    companion object {
        const val MAX_ERROR_BODY_CHARS = 200

        /** Tolerant parser: malformed JSON or invalid action payloads degrade to a text-only reply. */
        fun parseReply(content: String, context: AssistantContext, mapper: ObjectMapper = ObjectMapper()): AssistantReply {
            val node = runCatching { mapper.readTree(content) }.getOrNull()
                ?: return AssistantReply(content.take(500), "openai", "unparsed", null)
            val text = node["text"]?.asString()?.takeIf { it.isNotBlank() }?.take(1000)
                ?: return AssistantReply(content.take(500), "openai", "unparsed", null)
            val proposal = node["action"]?.takeIf { it.isObject }?.let { parseProposal(it, context) }
            return AssistantReply(text, "openai", "chat", proposal)
        }

        private fun parseProposal(action: tools.jackson.databind.JsonNode, context: AssistantContext): ActionProposal? {
            return runCatching {
                when (action["type"]?.asString()) {
                    "BOOKING" -> {
                        val serviceId = UUID.fromString(action["serviceId"]?.asString())
                        val offer = context.offers.firstOrNull { it.serviceId == serviceId } ?: return null
                        val startsAt = Instant.parse(action["startsAt"]?.asString())
                        ActionProposal(
                            AiActionType.BOOKING,
                            mapOf("serviceId" to serviceId.toString(), "petId" to context.petId?.toString(), "startsAt" to startsAt.toString(),
                                "serviceName" to offer.serviceName, "partnerName" to offer.partnerName, "priceCents" to offer.priceCents),
                            offer.sponsored, offer.campaignId,
                        )
                    }
                    "REMINDER" -> {
                        val recordType = action["recordType"]?.asString()?.uppercase()
                        require(recordType in listOf("VACCINE", "DEWORMING", "VET_VISIT", "MEDICATION"))
                        val name = action["name"]?.asString()?.take(120)?.takeIf { it.isNotBlank() } ?: return null
                        val dueOn = LocalDate.parse(action["dueOn"]?.asString())
                        ActionProposal(
                            AiActionType.REMINDER,
                            mapOf("petId" to context.petId?.toString(), "type" to recordType, "name" to name, "dueOn" to dueOn.toString()),
                        )
                    }
                    "CAPTION" -> {
                        val caption = action["caption"]?.asString()?.takeIf { it.isNotBlank() } ?: return null
                        ActionProposal(AiActionType.CAPTION, mapOf("caption" to caption))
                    }
                    "PLAYDATE" -> ActionProposal(
                        AiActionType.PLAYDATE,
                        mapOf("petId" to context.petId?.toString(), "mode" to "NOW", "message" to (action["message"]?.asString() ?: "")),
                    )
                    else -> null
                }
            }.getOrElse { null }
        }
    }
}

class AssistantProviderException(message: String) : RuntimeException(message)

/** Tries OpenAI first when configured; any failure (quota, network, contract) degrades to the deterministic local assistant. */
class DelegatingAssistantProvider(
    private val local: LocalAssistantProvider,
    private val openai: OpenAiAssistantProvider?,
) : AssistantProviderPort {

    private val log = LoggerFactory.getLogger(DelegatingAssistantProvider::class.java)

    override fun reply(context: AssistantContext): AssistantReply {
        if (openai != null) {
            try {
                return openai.reply(context)
            } catch (e: Exception) {
                log.warn("openai assistant unavailable, falling back to local rules: {}", e.message)
            }
        }
        return local.reply(context)
    }
}
