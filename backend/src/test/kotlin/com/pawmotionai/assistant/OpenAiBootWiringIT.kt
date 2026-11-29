package com.pawmotionai.assistant

import com.pawmotionai.support.ApiIntegrationTest
import com.sun.net.httpserver.HttpServer
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.TestPropertySource
import java.net.InetSocketAddress
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * End-to-end boot proof of the OpenAI chain (D-009): with a key configured, a chat message sent through the
 * real API must reach the OpenAI-compatible endpoint. Guards against wiring regressions that silently keep
 * the local fallback active even when a key is present — the production "nothing arrives at OpenAI" symptom.
 */
@ActiveProfiles("local")
@TestPropertySource(properties = [
    "app.openai.api-key=sk-boot-test",
    "app.openai.base-url=http://127.0.0.1:${OpenAiBootWiringIT.MOCK_PORT}",
])
class OpenAiBootWiringIT : ApiIntegrationTest() {

    companion object {
        const val MOCK_PORT = 18930
        val hits = AtomicInteger()
        lateinit var server: HttpServer

        @BeforeAll
        @JvmStatic
        fun startMock() {
            server = HttpServer.create(InetSocketAddress("127.0.0.1", MOCK_PORT), 0)
            server.createContext("/v1/chat/completions") { exchange ->
                hits.incrementAndGet()
                exchange.requestBody.readAllBytes()
                val body = """
                    {"id":"chatcmpl-boot","choices":[{"index":0,"message":{"role":"assistant",
                     "content":"{\"text\":\"Boot-test reply from openai\"}"},"finish_reason":"stop"}]}
                """.trimIndent().toByteArray()
                exchange.sendResponseHeaders(200, body.size.toLong())
                exchange.responseBody.use { it.write(body) }
            }
            server.start()
        }

        @AfterAll
        @JvmStatic
        fun stopMock() = server.stop(0)
    }

    @Test
    fun `a chat message reaches the openai-compatible endpoint when the key is configured`() {
        val owner = registerOwner("Aline")
        val pet = createPet(owner)
        val conversation = expect(201, call("POST", "/api/assistant/conversations", owner.token, mapOf("petId" to pet.toString())))

        val before = hits.get()
        val reply = expect(200, call("POST", "/api/assistant/conversations/${conversation["id"].asString()}/messages",
            owner.token, mapOf("content" to "hello, what can you do?")))

        assertTrue(hits.get() > before, "no request reached the OpenAI-compatible endpoint — the chain is broken")
        assertEquals("Boot-test reply from openai", reply["assistantMessage"]["content"].asString())
    }
}
