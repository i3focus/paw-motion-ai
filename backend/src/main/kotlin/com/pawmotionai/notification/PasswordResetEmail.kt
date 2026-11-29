package com.pawmotionai.notification

import com.pawmotionai.configuration.MailProperties
import com.pawmotionai.shared.LogSafe
import org.slf4j.LoggerFactory
import org.springframework.core.io.ClassPathResource
import org.springframework.stereotype.Component
import org.springframework.stereotype.Service
import java.time.Year
import java.net.URLEncoder

/** Inbound port consumed by the identity module (ADR-0027) for the reset and post-change confirmation emails. */
interface SendPasswordResetEmailUseCase {

    fun sendResetLink(email: String, displayName: String, rawToken: String)

    fun sendPasswordChangedConfirmation(email: String, displayName: String)
}

/** Renders the password reset email templates bundled in `resources/templates/email`. */
@Component
class PasswordResetEmailTemplates(private val properties: MailProperties) {

    private val resetTemplate = load(RESET_TEMPLATE_PATH)
    private val changedTemplate = load(CHANGED_TEMPLATE_PATH)

    fun resetEmail(displayName: String, rawToken: String): RenderedEmail {
        val resetUrl = "${properties.appBaseUrl}/reset-password?token=${URLEncoder.encode(rawToken, Charsets.UTF_8)}"
        val html = render(resetTemplate, mapOf(
            "displayName" to displayName,
            "resetUrl" to resetUrl,
            "supportEmail" to properties.supportEmail,
            "year" to Year.now().value.toString()))
        val text = """
            Reset your Paw Motion AI password

            Hi $displayName, we received a request to reset the password of your account.
            This link is valid for 30 minutes and can be used only once:

            $resetUrl

            Didn't ask for this? You can ignore this email — your password stays the same.
            If you keep receiving these requests, write to ${properties.supportEmail}.
        """.trimIndent()
        return RenderedEmail("Reset your Paw Motion AI password", html, text)
    }

    fun changedEmail(displayName: String): RenderedEmail {
        val html = render(changedTemplate, mapOf(
            "displayName" to displayName,
            "appUrl" to properties.appBaseUrl,
            "supportEmail" to properties.supportEmail,
            "year" to Year.now().value.toString()))
        val text = """
            Your Paw Motion AI password was changed

            Hi $displayName, the password of your account has just been changed.
            For your security, all previous sessions were signed out — sign in again with your new password.

            Wasn't you? Your account may be compromised. Reset your password again right away
            and contact us at ${properties.supportEmail}.

            Open Paw Motion AI: ${properties.appBaseUrl}
        """.trimIndent()
        return RenderedEmail("Your Paw Motion AI password was changed", html, text)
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
        const val RESET_TEMPLATE_PATH = "templates/email/password-reset.html"
        const val CHANGED_TEMPLATE_PATH = "templates/email/password-changed.html"
        val PLACEHOLDER = Regex("\\{\\{\\s*([a-zA-Z]+)\\s*}}")
    }
}

/**
 * Delivers the rendered emails through the configured gateway, after the triggering transaction commits.
 * Delivery failures are logged but never propagate — a broken mail provider must not break the reset flow.
 */
@Service
class PasswordResetEmailService(
    private val templates: PasswordResetEmailTemplates,
    private val sender: EmailSenderPort,
    private val dispatcher: PostCommitDispatcher,
) : SendPasswordResetEmailUseCase {

    private val log = LoggerFactory.getLogger(PasswordResetEmailService::class.java)

    override fun sendResetLink(email: String, displayName: String, rawToken: String) =
        deliver(email, templates.resetEmail(displayName, rawToken), "reset")

    override fun sendPasswordChangedConfirmation(email: String, displayName: String) =
        deliver(email, templates.changedEmail(displayName), "confirmation")

    private fun deliver(email: String, rendered: RenderedEmail, kind: String) {
        dispatcher.afterCommit {
            var lastFailure: Throwable? = null
            for (attempt in 1..MAX_ATTEMPTS) {
                val result = runCatching { sender.send(OutboundEmail(email, rendered.subject, rendered.html, rendered.text)) }
                if (result.isSuccess) {
                    log.info("password {} email queued to={} id={}", kind, LogSafe.email(email), result.getOrNull())
                    return@afterCommit
                }
                lastFailure = result.exceptionOrNull()
                if (attempt < MAX_ATTEMPTS) Thread.sleep(RETRY_BACKOFF_MS)
            }
            log.warn("password {} email failed to={} reason={}", kind, LogSafe.email(email), lastFailure?.javaClass?.simpleName)
        }
    }

    private companion object {
        const val MAX_ATTEMPTS = 2
        const val RETRY_BACKOFF_MS = 300L
    }
}
