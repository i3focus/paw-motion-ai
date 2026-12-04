package com.pawmotionai.assistant

import com.sun.net.httpserver.HttpServer
import tools.jackson.databind.ObjectMapper
import java.net.InetSocketAddress
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID
import java.util.concurrent.atomic.AtomicReference
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

/**
 * Round-trip against a mock server mimicking the real OpenAI API shape: proves the wire format,
 * the auth header, and that HTTP error bodies reach the exception (production diagnosability).
 */
class OpenAiAssistantProviderRoundTripTest {

    private lateinit var server: HttpServer
    private val mapper = ObjectMapper()
    private val capturedBody = AtomicReference<String>()
    private val capturedAuth = AtomicReference<String>()
    private var statusToReturn = 200
    private var responseBody = ""

    private val context = AssistantContext(
        UUID.randomUUID(), "Luna", "dog", "book a groom",
        listOf(ServiceOffer(UUID.randomUUID(), "Full groom", "Happy Paws", 12000, true, UUID.randomUUID())),
        LocalDate.now(ZoneOffset.UTC),
    )

    @BeforeTest
    fun startServer() {
        server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/chat/completions") { exchange ->
            capturedAuth.set(exchange.requestHeaders.getFirst("Authorization"))
            capturedBody.set(exchange.requestBody.readBytes().toString(Charsets.UTF_8))
            val bytes = responseBody.toByteArray(Charsets.UTF_8)
            exchange.sendResponseHeaders(statusToReturn, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
    }

    @AfterTest
    fun stopServer() = server.stop(0)

    private fun provider(model: String = "gpt-4o-mini") = OpenAiAssistantProvider(
        "sk-test-key", model, "http://127.0.0.1:${server.address.port}", 5000, mapper)

    @Test
    fun `sends a well-formed chat completion request and parses the reply`() {
        responseBody = """
            {"id":"chatcmpl-1","object":"chat.completion","created":1,"model":"gpt-4o-mini",
             "choices":[{"index":0,"message":{"role":"assistant","content":"{\"text\":\"I can help with that!\"}"},"finish_reason":"stop"}],
             "usage":{"prompt_tokens":10,"completion_tokens":5,"total_tokens":15}}
        """.trimIndent()

        val reply = provider().reply(context)

        assertEquals("I can help with that!", reply.text)
        assertEquals("openai", reply.provider)
        assertEquals("chat", reply.model)
        assertEquals("Bearer sk-test-key", capturedAuth.get())

        val sent = mapper.readTree(capturedBody.get())
        assertEquals("gpt-4o-mini", sent["model"].asString())
        assertEquals("system", sent["messages"][0]["role"].asString())
        assertEquals("user", sent["messages"][1]["role"].asString())
        assertTrue(sent["messages"][1]["content"].asString().contains("book a groom"))
        assertEquals("json_object", sent["response_format"]["type"].asString())
        assertEquals(500, sent["max_completion_tokens"].asInt())
        assertTrue(sent["max_tokens"] == null || sent["max_tokens"].isNull, "deprecated max_tokens must not be sent")
        assertEquals(0.7, sent["temperature"].asDouble())
    }

    @Test
    fun `omits sampling parameters for reasoning models`() {
        responseBody = """{"choices":[{"message":{"role":"assistant","content":"{\"text\":\"ok\"}"}}]}"""

        provider("gpt-5-mini").reply(context)

        val sent = mapper.readTree(capturedBody.get())
        assertTrue(sent["temperature"] == null || sent["temperature"].isNull, "reasoning models reject temperature")
        assertEquals(2000, sent["max_completion_tokens"].asInt(), "reasoning tokens count against the budget")
    }


    @Test
    fun `strips a rejected parameter and retries with a raised reasoning budget`() {
        // Server behaves like a reasoning model: any request carrying temperature fails with the
        // documented unsupported-value error; requests without it succeed.
        server.removeContext("/v1/chat/completions")
        val calls = java.util.concurrent.atomic.AtomicInteger(0)
        server.createContext("/v1/chat/completions") { exchange ->
            calls.incrementAndGet()
            val body = exchange.requestBody.readBytes().toString(Charsets.UTF_8)
            capturedBody.set(body)
            val (status, response) = if ("\"temperature\"" in body) {
                400 to """{"error":{"message":"Unsupported value: 'temperature' does not support 0.7 with this model. Only the default (1) value is supported.","type":"invalid_request_error","param":"temperature","code":"unsupported_value"}}"""
            } else {
                200 to """{"choices":[{"message":{"role":"assistant","content":"{\"text\":\"retried ok\"}"}}]}"""
            }
            val bytes = response.toByteArray(Charsets.UTF_8)
            exchange.sendResponseHeaders(status.toLong().toInt(), bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }

        // A chat-family name keeps temperature in the first attempt — exactly the production scenario.
        val reply = provider("gpt-5.2-chat-latest").reply(context)

        assertEquals("retried ok", reply.text)
        assertEquals(2, calls.get(), "first attempt must fail, second must succeed without the parameter")
        val resent = mapper.readTree(capturedBody.get())
        assertTrue(resent["temperature"] == null || resent["temperature"].isNull)
        assertEquals(2000, resent["max_completion_tokens"].asInt(), "reasoning tokens need the raised budget")
    }

    @Test
    fun `includes bounded prior conversation turns before the current user message`() {
        responseBody = """
            {"choices":[{"message":{"role":"assistant","content":"{\"text\":\"Context remembered.\"}"}}]}
        """.trimIndent()
        val withHistory = context.copy(history = listOf(
            AssistantMessageTurn("USER", "My dog is afraid of dryers"),
            AssistantMessageTurn("ASSISTANT", "We can look for a gentle grooming service"),
        ))

        val reply = provider().reply(withHistory)

        assertEquals("Context remembered.", reply.text)
        val sent = mapper.readTree(capturedBody.get())
        val messages = sent["messages"]
        assertEquals(4, messages.size())
        assertEquals("system", messages[0]["role"].asString())
        assertEquals("user", messages[1]["role"].asString())
        assertEquals("My dog is afraid of dryers", messages[1]["content"].asString())
        assertEquals("assistant", messages[2]["role"].asString())
        assertEquals("user", messages[3]["role"].asString())
        assertEquals("book a groom", messages[3]["content"].asString())
    }

    @Test
    fun `http error surfaces status code and response body for diagnosis`() {
        statusToReturn = 401
        responseBody = """{"error":{"message":"Incorrect API key provided","type":"invalid_request_error"}}"""

        val exception = assertFailsWith<AssistantProviderException> { provider().reply(context) }

        assertTrue(exception.message!!.contains("HTTP 401"), "status code missing: ${exception.message}")
        assertTrue(exception.message!!.contains("Incorrect API key"), "error body missing: ${exception.message}")
    }

    @Test
    fun `quota exhaustion error surfaces the real reason`() {
        statusToReturn = 429
        responseBody = """{"error":{"message":"You exceeded your current quota","type":"insufficient_quota"}}"""

        val exception = assertFailsWith<AssistantProviderException> { provider().reply(context) }

        assertTrue(exception.message!!.contains("insufficient_quota") || exception.message!!.contains("quota"))
    }

    @Test
    fun `missing message content fails instead of returning garbage`() {
        responseBody = """{"id":"chatcmpl-1","choices":[{"index":0,"message":{"role":"assistant","content":null}}]}"""

        assertFailsWith<AssistantProviderException> { provider().reply(context) }
    }
}
