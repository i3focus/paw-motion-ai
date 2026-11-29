package com.pawmotionai.notification

import com.pawmotionai.configuration.MailProperties
import com.pawmotionai.shared.LogSafe
import org.slf4j.LoggerFactory
import org.springframework.core.io.ClassPathResource
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import java.math.BigDecimal
import java.time.Year
import java.util.UUID

/** Inbound port consumed by the billing module when a credit purchase is confirmed (payment success). */
interface SendCreditPurchaseEmailUseCase {

    fun sendPurchaseConfirmation(partnerId: UUID, credits: Long, amountPaid: BigDecimal, currency: String,
                                 transactionId: UUID)
}

/** Renders the credit purchase receipt template bundled in `resources/templates/email`. */
@Component
class CreditPurchaseEmailTemplates(private val properties: MailProperties) {

    private val purchaseTemplate = load(TEMPLATE_PATH)

    fun purchaseEmail(displayName: String, credits: Long, amountPaid: BigDecimal, currency: String,
                      transactionId: UUID): RenderedEmail {
        val amountFormatted = "${amountPaid.setScale(2, java.math.RoundingMode.HALF_UP).toPlainString()} $currency"
        val html = render(purchaseTemplate, mapOf(
            "displayName" to displayName,
            "credits" to credits.toString(),
            "amountPaid" to amountFormatted,
            "transactionId" to transactionId.toString(),
            "partnerUrl" to properties.partnerPortalBaseUrl,
            "supportEmail" to properties.supportEmail,
            "year" to Year.now().value.toString()))
        val text = """
            Payment confirmed, $displayName!

            Your credit purchase was completed successfully and the credits are already available in your wallet.

            Purchase receipt
            - Credits added: $credits
            - Amount paid: $amountFormatted
            - Reference: $transactionId

            Open the partner portal: ${properties.partnerPortalBaseUrl}

            Didn't recognize this purchase? Contact us right away at ${properties.supportEmail}.
        """.trimIndent()
        return RenderedEmail("Your Paw Motion AI credit purchase is confirmed", html, text)
    }

    private fun render(template: String, values: Map<String, String>): String =
        PLACEHOLDER.replace(template) { match ->
            values[match.groupValues[1]]?.let(::escapeHtml) ?: match.value
        }

    private fun load(path: String): String =
        ClassPathResource(path).inputStream.use { it.readBytes().toString(Charsets.UTF_8) }

    private fun escapeHtml(value: String): String = buildString(value.length) {
        for (char in value) {
            when (char) {
                '&' -> append("&amp;")
                '<' -> append("&lt;")
                '>' -> append("&gt;")
                '"' -> append("&quot;")
                '\'' -> append("&#39;")
                else -> append(char)
            }
        }
    }

    private companion object {
        const val TEMPLATE_PATH = "templates/email/credit-purchase.html"
        val PLACEHOLDER = Regex("\\{\\{\\s*([a-zA-Z]+)\\s*}}")
    }
}

/**
 * Delivers the purchase receipt email after the billing transaction commits. The partner contact is resolved
 * inside the post-commit task — never inside the billing transaction — so a lookup or delivery failure can
 * never roll back a credit grant. Delivery failures are logged but never propagate.
 */
@Service
class CreditPurchaseEmailService(
    private val templates: CreditPurchaseEmailTemplates,
    private val sender: EmailSenderPort,
    private val dispatcher: PostCommitDispatcher,
    private val jdbc: JdbcClient,
) : SendCreditPurchaseEmailUseCase {

    private val log = LoggerFactory.getLogger(CreditPurchaseEmailService::class.java)

    override fun sendPurchaseConfirmation(partnerId: UUID, credits: Long, amountPaid: BigDecimal, currency: String,
                                          transactionId: UUID) {
        dispatcher.afterCommit {
            val contact = resolveContact(partnerId)
            if (contact == null) {
                log.warn("credit purchase email skipped: no active account for partnerId={}", partnerId)
                return@afterCommit
            }
            val (email, displayName) = contact
            val rendered = templates.purchaseEmail(displayName, credits, amountPaid, currency, transactionId)
            var lastFailure: Throwable? = null
            for (attempt in 1..MAX_ATTEMPTS) {
                val result = runCatching { sender.send(OutboundEmail(email, rendered.subject, rendered.html, rendered.text)) }
                if (result.isSuccess) {
                    log.info("credit purchase email queued to={} id={}", LogSafe.email(email), result.getOrNull())
                    return@afterCommit
                }
                lastFailure = result.exceptionOrNull()
                if (attempt < MAX_ATTEMPTS) Thread.sleep(RETRY_BACKOFF_MS)
            }
            log.warn("credit purchase email failed to={} reason={}", LogSafe.email(email), lastFailure?.javaClass?.simpleName)
        }
    }

    private fun resolveContact(partnerId: UUID): Pair<String, String>? =
        jdbc.sql("SELECT email, display_name FROM owners WHERE id = :id AND status = 'ACTIVE'")
            .param("id", partnerId)
            .query { rs, _ -> rs.getString("email") to rs.getString("display_name") }
            .optional().orElse(null)

    private companion object {
        const val MAX_ATTEMPTS = 2
        const val RETRY_BACKOFF_MS = 300L
    }
}
