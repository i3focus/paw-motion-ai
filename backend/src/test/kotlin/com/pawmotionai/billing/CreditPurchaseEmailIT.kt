package com.pawmotionai.billing

import com.pawmotionai.notification.EmailSendException
import com.pawmotionai.notification.EmailSenderPort
import com.pawmotionai.notification.OutboundEmail
import com.pawmotionai.preservation.PreservationApiTest
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.TestPropertySource
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Captures outbound email instead of delegating to the logging stub. */
class CapturingEmailSender : EmailSenderPort {
    val sent = CopyOnWriteArrayList<OutboundEmail>()

    @Volatile
    var failing = false

    override fun send(message: OutboundEmail): String? {
        if (failing) throw EmailSendException("provider down")
        sent.add(message)
        return "capture-id"
    }
}

/**
 * End-to-end: a successful payment webhook confirms the purchase, credits the wallet and emails the receipt
 * to the partner. The capturing sender overrides the `emailGateway` bean (bean overriding enabled below).
 */
@ActiveProfiles("local")
@TestPropertySource(properties = [
    "app.billing.provider=fake",
    "app.billing.fake-webhook-secret=credit-purchase-email-test-secret",
    "spring.main.allow-bean-definition-overriding=true",
])
class CreditPurchaseEmailIT : PreservationApiTest() {

    @TestConfiguration
    class CapturingEmailConfiguration {
        // Same bean name overrides the production gateway (overriding enabled above); @Primary wins
        // among the remaining EmailSenderPort candidates (logging/resend components stay in the context).
        @Bean
        @org.springframework.context.annotation.Primary
        fun emailGateway(): CapturingEmailSender = CapturingEmailSender()
    }

    @Autowired
    private lateinit var capturingSender: CapturingEmailSender

    private val webhookSecret = "credit-purchase-email-test-secret"

    @BeforeEach
    fun clearCapture() {
        capturingSender.sent.clear()
        capturingSender.failing = false
    }

    private fun createPurchase(partner: Session, amount: Int): String {
        val created = expect(201, rawCall("POST", "/api/partner/billing/purchases", partner.token, """{"amount":$amount}""",
            mapOf("Idempotency-Key" to UUID.randomUUID().toString())))
        return created["id"].asString()
    }

    private fun webhook(eventId: String, transactionId: String) = rawCall(
        "POST", "/api/webhooks/payments/fake", null,
        """{"id":"$eventId","event":"checkout.completed","devMode":true,"data":{"transactionId":"$transactionId"}}""",
        mapOf("x-fake-webhook-secret" to webhookSecret),
    )

    private fun awaitEmails(count: Int, timeoutMs: Long = 5000): List<OutboundEmail> {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            if (capturingSender.sent.size >= count) return capturingSender.sent.toList()
            Thread.sleep(50)
        }
        return capturingSender.sent.toList()
    }

    private fun partnerEmail(partner: Session): String =
        jdbc.queryForObject("SELECT email FROM owners WHERE id = ?", String::class.java, partner.ownerId)!!

    @Test
    fun `successful payment webhook emails the purchase receipt to the partner`() {
        val partner = registerOwner("Spa", role = "PARTNER")
        fundPartner(partner, credits = 0)
        val transactionId = createPurchase(partner, 500)

        assertEquals(200, webhook("evt-${UUID.randomUUID()}", transactionId).status)

        val emails = awaitEmails(1)
        assertEquals(1, emails.size, "expected exactly one receipt email, got ${emails.size}")
        val email = emails.single()
        assertEquals(partnerEmail(partner), email.to)
        assertEquals("Your Paw Motion AI credit purchase is confirmed", email.subject)
        assertTrue(email.html.contains("500"), "credits missing: ${email.text}")
        assertTrue(email.text.contains("500.00 BRL"), "amount missing: ${email.text}")
        assertTrue(email.text.contains(transactionId), "reference missing: ${email.text}")
    }

    @Test
    fun `redelivered or repeated webhook events never resend the receipt`() {
        val partner = registerOwner("Spa", role = "PARTNER")
        fundPartner(partner, credits = 0)
        val transactionId = createPurchase(partner, 250)

        assertEquals(200, webhook("evt-${UUID.randomUUID()}", transactionId).status)
        assertEquals(1, awaitEmails(1).size)

        // A second provider event for the same transaction reconfirms nothing: no new credit, no new email.
        assertEquals(200, webhook("evt-${UUID.randomUUID()}", transactionId).status)
        Thread.sleep(500)
        assertEquals(1, capturingSender.sent.size, "duplicate confirmation must not resend the receipt")
    }

    @Test
    fun `a broken mail provider never rolls back the granted credit`() {
        val partner = registerOwner("Spa", role = "PARTNER")
        fundPartner(partner, credits = 0)
        val transactionId = createPurchase(partner, 100)
        capturingSender.failing = true

        assertEquals(200, webhook("evt-${UUID.randomUUID()}", transactionId).status)
        Thread.sleep(500)
        assertEquals(100L, mainBalance(partner), "credit must be granted regardless of email outcome")
        assertEquals(0, capturingSender.sent.size)
    }
}
