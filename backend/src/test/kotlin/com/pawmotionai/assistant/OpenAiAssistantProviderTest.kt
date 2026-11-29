package com.pawmotionai.assistant

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class OpenAiAssistantProviderTest {

    private val offerId = UUID.randomUUID()
    private val petId = UUID.randomUUID()
    private val context = AssistantContext(
        petId, "Luna", "dog", "book a groom",
        listOf(ServiceOffer(offerId, "Full groom", "Happy Paws", 12000, true, UUID.randomUUID())),
        LocalDate.now(ZoneOffset.UTC),
    )

    @Test
    fun `parses a booking proposal preserving sponsored attribution`() {
        val startsAt = Instant.now().plusSeconds(86400).toString()
        val json = """{"text":"I can book that.","action":{"type":"BOOKING","serviceId":"$offerId","startsAt":"$startsAt"}}"""
        val reply = OpenAiAssistantProvider.parseReply(json, context)
        assertEquals("I can book that.", reply.text)
        val proposal = assertNotNull(reply.proposal)
        assertEquals(AiActionType.BOOKING, proposal.type)
        assertEquals(offerId.toString(), proposal.payload["serviceId"])
        assertEquals(petId.toString(), proposal.payload["petId"])
        assertEquals(true, proposal.sponsored)
    }

    @Test
    fun `parses a vaccine reminder into the health-record payload shape`() {
        val json = """{"text":"Reminder ready.","action":{"type":"REMINDER","recordType":"vaccine","name":"Rabies booster","dueOn":"2026-02-01"}}"""
        val proposal = assertNotNull(OpenAiAssistantProvider.parseReply(json, context).proposal)
        assertEquals(AiActionType.REMINDER, proposal.type)
        assertEquals("VACCINE", proposal.payload["type"])
        assertEquals("Rabies booster", proposal.payload["name"])
        assertEquals("2026-02-01", proposal.payload["dueOn"])
    }

    @Test
    fun `drops a booking for a service that was never offered`() {
        val json = """{"text":"Sure.","action":{"type":"BOOKING","serviceId":"${UUID.randomUUID()}","startsAt":"${Instant.now()}"}}"""
        assertNull(OpenAiAssistantProvider.parseReply(json, context).proposal)
    }

    @Test
    fun `drops malformed actions and invalid dates but keeps the text`() {
        val badDate = """{"text":"Here you go.","action":{"type":"REMINDER","recordType":"VACCINE","name":"X","dueOn":"next week"}}"""
        val reply = OpenAiAssistantProvider.parseReply(badDate, context)
        assertEquals("Here you go.", reply.text)
        assertNull(reply.proposal)

        val garbage = OpenAiAssistantProvider.parseReply("not json at all", context)
        assertTrue(garbage.text.isNotBlank())
        assertNull(garbage.proposal)
    }

    @Test
    fun `caption and playdate proposals round-trip`() {
        val caption = OpenAiAssistantProvider.parseReply("""{"text":"t","action":{"type":"CAPTION","caption":"Luna day out"}}""", context).proposal
        assertEquals("Luna day out", caption?.payload?.get("caption"))
        val playdate = OpenAiAssistantProvider.parseReply("""{"text":"t","action":{"type":"PLAYDATE","message":"come play"}}""", context).proposal
        assertEquals("come play", playdate?.payload?.get("message"))
        assertEquals(petId.toString(), playdate?.payload?.get("petId"))
    }
}

class DelegatingAssistantProviderTest {

    private val context = AssistantContext(null, null, null, "hello", emptyList())

    @Test
    fun `falls back to the local assistant when openai throws`() {
        val failing = OpenAiAssistantProvider("bad-key", "gpt-4o-mini", "http://localhost:1", 200, tools.jackson.databind.ObjectMapper())
        val reply = DelegatingAssistantProvider(LocalAssistantProvider(), failing).reply(context)
        assertEquals("local-rules", reply.provider)
    }

    @Test
    fun `uses the local assistant when openai is not configured`() {
        val reply = DelegatingAssistantProvider(LocalAssistantProvider(), null).reply(context)
        assertEquals("local-rules", reply.provider)
    }
}
