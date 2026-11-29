package com.pawmotionai.notification

import com.pawmotionai.configuration.MailProperties
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.util.UUID

class CreditPurchaseEmailTemplatesTest {

    private val properties = MailProperties().apply {
        partnerPortalBaseUrl = "https://app.i3pet.com.br/partner"
        supportEmail = "support@i3pet.com.br"
    }
    private val templates = CreditPurchaseEmailTemplates(properties)
    private val transactionId = UUID.randomUUID()

    @Test
    fun rendersReceiptWithCreditsAmountAndReference() {
        val email = templates.purchaseEmail("Bruno", 500, BigDecimal("500.00"), "BRL", transactionId)

        assertEquals("Your Paw Motion AI credit purchase is confirmed", email.subject)
        assertTrue(email.html.contains("Payment confirmed, Bruno!"))
        assertTrue(email.html.contains("500"), "credits missing")
        assertTrue(email.html.contains("500.00 BRL"), "formatted amount missing: ${email.html}")
        assertTrue(email.html.contains(transactionId.toString()), "reference missing")
        assertTrue(email.html.contains("href=\"https://app.i3pet.com.br/partner\""))
        assertTrue(email.text.contains("Credits added: 500"))
        assertTrue(email.text.contains("Amount paid: 500.00 BRL"))
        assertTrue(email.text.contains("Reference: $transactionId"))
    }

    @Test
    fun formatsFractionalAmountsWithoutScientificNotation() {
        val email = templates.purchaseEmail("Bruno", 137, BigDecimal("137.50"), "BRL", transactionId)

        assertTrue(email.text.contains("137.50 BRL"), "fractional amount wrong: ${email.text}")
        assertFalse(email.text.contains("E+"), "scientific notation leaked: ${email.text}")
    }

    @Test
    fun warnsAboutUnrecognizedPurchases() {
        val email = templates.purchaseEmail("Bruno", 10, BigDecimal("10.00"), "BRL", transactionId)

        assertTrue(email.text.contains("Didn't recognize this purchase?"))
        assertTrue(email.html.contains("support@i3pet.com.br"))
    }

    @Test
    fun escapesUserControlledValuesInsideTheHtmlTemplate() {
        val email = templates.purchaseEmail("<script>alert(1)</script>", 10, BigDecimal.TEN, "BRL", transactionId)

        assertFalse(email.html.contains("<script>alert(1)</script>"))
        assertTrue(email.html.contains("&lt;script&gt;alert(1)&lt;/script&gt;"))
    }
}
