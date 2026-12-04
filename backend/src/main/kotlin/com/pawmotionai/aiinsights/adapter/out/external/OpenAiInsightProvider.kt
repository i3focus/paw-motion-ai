package com.pawmotionai.aiinsights.adapter.out.external

import com.pawmotionai.aiinsights.application.port.out.AiInsightProviderPort
import com.pawmotionai.aiinsights.application.port.out.InsightDraft
import com.pawmotionai.aiinsights.application.port.out.InsightPrompt
import com.pawmotionai.shared.OpenAiModelSupport
import tools.jackson.databind.ObjectMapper
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.util.Locale

/**
 * OpenAI-backed insight generator. Plain-text completion; the generated text is validated downstream by
 * [com.pawmotionai.aiinsights.domain.service.InsightValidator]. Any failure (non-2xx, timeout, parse)
 * throws and the use case degrades to the deterministic local insight (D-009).
 */
class OpenAiInsightProvider(
    private val apiKey: String,
    private val model: String,
    baseUrl: String,
    timeoutMs: Long,
    private val mapper: ObjectMapper,
) : AiInsightProviderPort {

    private val endpoint: URI = URI.create("$baseUrl/v1/chat/completions")
    private val client: HttpClient = HttpClient.newBuilder()
        .connectTimeout(Duration.ofMillis(timeoutMs))
        .build()
    private val readTimeout: Duration = Duration.ofMillis(timeoutMs * 2)

    override fun generate(prompt: InsightPrompt): InsightDraft {
        // Same adaptive strategy as the assistant provider: known reasoning models skip sampling
        // parameters, and any parameter the API still rejects is stripped and retried once per parameter.
        val reasoning = !OpenAiModelSupport.supportsSamplingParameters(model)
        val body = mutableMapOf<String, Any>(
            "model" to model,
            "messages" to listOf(
                mapOf("role" to "system", "content" to SYSTEM_PROMPT),
                mapOf("role" to "user", "content" to buildUserPrompt(prompt)),
            ),
            "max_completion_tokens" to (if (reasoning) 800 else 220),
        )
        if (!reasoning) body["temperature"] = 0.7

        var response = send(body)
        var retries = 0
        while (response.statusCode() == 400 && retries < 3) {
            val rejected = OpenAiModelSupport.unsupportedDroppableParameter(response.body(), mapper) ?: break
            if (body.remove(rejected) == null) break
            if (rejected == "temperature" || rejected == "top_p") body["max_completion_tokens"] = 800
            retries++
            response = send(body)
        }
        if (response.statusCode() !in 200..299) {
            throw OpenAiInsightException(
                "OpenAI returned HTTP ${response.statusCode()}: ${response.body().take(MAX_ERROR_BODY_CHARS)}")
        }

        // Same null-content hardening as the assistant provider: only textual content is a real reply.
        val contentNode = mapper.readTree(response.body())["choices"]?.get(0)?.get("message")?.get("content")
        val cleaned = contentNode?.takeIf { it.isTextual }?.asString()?.trim()?.takeIf { it.isNotBlank() }
            ?: throw OpenAiInsightException("OpenAI response had no message content")
        return InsightDraft(cleaned, PROVIDER, model)
    }

    private fun send(payload: Map<String, Any>): HttpResponse<String> {
        val request = HttpRequest.newBuilder(endpoint)
            .timeout(readTimeout)
            .header("Authorization", "Bearer $apiKey")
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(payload)))
            .build()
        return try {
            client.send(request, HttpResponse.BodyHandlers.ofString())
        } catch (e: Exception) {
            throw OpenAiInsightException("OpenAI insight request failed: ${e.message}", e)
        }
    }

    private fun buildUserPrompt(prompt: InsightPrompt): String {
        val subject = prompt.petName ?: "the pet"
        return String.format(
            Locale.ROOT,
            "Write a wellness insight for %s based on the last %d days: %d activities recorded, " +
                "%.1f km total distance, %d minutes total duration.",
            subject, prompt.periodDays, prompt.activityCount,
            prompt.distanceMeters / 1000.0, prompt.durationSeconds / 60,
        )
    }

    private companion object {
        const val PROVIDER = "openai"
        const val MAX_ERROR_BODY_CHARS = 200
        val SYSTEM_PROMPT = """
            You are a pet wellness analyst for a pet activity tracking app. Write a short motivational
            insight (2-3 sentences, max 800 characters) summarizing the pet's recent activity. Be warm,
            specific to the numbers given, and encourage consistency. Never mention medical conditions,
            diagnosis, treatment, or veterinary advice. Write in English. Reply with the insight text only,
            no preamble, no quotes.
        """.trimIndent().replace('\n', ' ')
    }
}

class OpenAiInsightException(message: String, cause: Throwable? = null) : RuntimeException(message, cause)
