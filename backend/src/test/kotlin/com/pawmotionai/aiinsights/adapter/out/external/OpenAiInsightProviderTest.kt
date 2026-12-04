package com.pawmotionai.aiinsights.adapter.out.external

import com.pawmotionai.aiinsights.application.port.out.InsightPrompt
import com.sun.net.httpserver.HttpServer
import tools.jackson.databind.ObjectMapper
import java.net.InetSocketAddress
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
 * the auth header, prompt content, and that HTTP error bodies reach the exception.
 */
class OpenAiInsightProviderTest {

    private lateinit var server: HttpServer
    private val mapper = ObjectMapper()
    private val capturedBody = AtomicReference<String>()
    private val capturedAuth = AtomicReference<String>()
    private var statusToReturn = 200
    private var responseBody = ""

    private val prompt = InsightPrompt(
        UUID.randomUUID(), UUID.randomUUID(), "Luna", 7, 12, 5400, 8300.0)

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

    private fun provider(model: String = "gpt-4o-mini") = OpenAiInsightProvider(
        "sk-test-key", model, "http://127.0.0.1:${server.address.port}", 5000, mapper)

    @Test
    fun `sends a well-formed request and parses plain-text insight`() {
        responseBody = """
            {"id":"chatcmpl-1","choices":[{"index":0,"message":{"role":"assistant",
             "content":"Luna stayed active this week with 12 activities totaling 8.3 km. Keep it up!"},"finish_reason":"stop"}]}
        """.trimIndent()

        val draft = provider().generate(prompt)

        assertEquals("Luna stayed active this week with 12 activities totaling 8.3 km. Keep it up!", draft.text)
        assertEquals("openai", draft.provider)
        assertEquals("gpt-4o-mini", draft.model)
        assertEquals("Bearer sk-test-key", capturedAuth.get())

        val sent = mapper.readTree(capturedBody.get())
        assertEquals("gpt-4o-mini", sent["model"].asString())
        assertEquals("system", sent["messages"][0]["role"].asString())
        val userMessage = sent["messages"][1]["content"].asString()
        assertTrue(userMessage.contains("Luna"), "pet name missing: $userMessage")
        assertTrue(userMessage.contains("12 activities"), "activity count missing: $userMessage")
        assertTrue(userMessage.contains("8.3 km"), "distance missing: $userMessage")
        assertEquals(220, sent["max_completion_tokens"].asInt())
        assertTrue(sent["max_tokens"] == null || sent["max_tokens"].isNull, "deprecated max_tokens must not be sent")
        assertEquals(0.7, sent["temperature"].asDouble())
    }

    @Test
    fun `omits sampling parameters for reasoning models`() {
        responseBody = """{"choices":[{"message":{"role":"assistant","content":"insight text"}}]}"""

        provider("gpt-5-mini").generate(prompt)

        val sent = mapper.readTree(capturedBody.get())
        assertTrue(sent["temperature"] == null || sent["temperature"].isNull, "reasoning models reject temperature")
    }

    @Test
    fun `http error surfaces status code and response body for diagnosis`() {
        statusToReturn = 401
        responseBody = """{"error":{"message":"Incorrect API key provided","type":"invalid_request_error"}}"""

        val exception = assertFailsWith<OpenAiInsightException> { provider().generate(prompt) }

        assertTrue(exception.message!!.contains("HTTP 401"), "status code missing: ${exception.message}")
        assertTrue(exception.message!!.contains("Incorrect API key"), "error body missing: ${exception.message}")
    }

    @Test
    fun `blank insight content throws so the use case falls back`() {
        responseBody = """{"choices":[{"index":0,"message":{"role":"assistant","content":"   "}}]}"""

        assertFailsWith<OpenAiInsightException> { provider().generate(prompt) }
    }

    @Test
    fun `missing message content throws`() {
        responseBody = """{"choices":[{"index":0,"message":{"role":"assistant"}}]}"""

        assertFailsWith<OpenAiInsightException> { provider().generate(prompt) }
    }

    @Test
    fun `unreachable server throws a connection failure`() {
        val deadProvider = OpenAiInsightProvider("sk-test", "gpt-4o-mini", "http://127.0.0.1:1", 1000, mapper)

        assertFailsWith<OpenAiInsightException> { deadProvider.generate(prompt) }
    }
}
