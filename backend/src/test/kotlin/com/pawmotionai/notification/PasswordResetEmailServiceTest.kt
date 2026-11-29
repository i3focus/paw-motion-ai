package com.pawmotionai.notification

import com.pawmotionai.configuration.MailProperties
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PasswordResetEmailServiceTest {

    private val sent = mutableListOf<OutboundEmail>()

    private val capturingSender = object : EmailSenderPort {
        override fun send(message: OutboundEmail): String? {
            sent.add(message)
            return "stub-id"
        }
    }

    private val failingSender = EmailSenderPort { throw EmailSendException("provider down") }

    private val inlineDispatcher = object : PostCommitDispatcher() {
        override fun afterCommit(task: Runnable) = task.run()
    }

    private fun service(sender: EmailSenderPort) =
        PasswordResetEmailService(PasswordResetEmailTemplates(MailProperties()), sender, inlineDispatcher)

    @Test
    fun `reset email carries the token link valid for 30 minutes`() {
        service(capturingSender).sendResetLink("ana@example.com", "Ana", "raw-token-123")

        val message = sent.single()
        assertEquals("ana@example.com", message.to)
        assertEquals("Reset your Paw Motion AI password", message.subject)
        assertTrue(message.html.contains("reset-password?token=raw-token-123"))
        assertTrue(message.text.contains("reset-password?token=raw-token-123"))
        assertTrue(message.text.contains("30 minutes"))
        assertTrue(message.html.contains("Ana"))
    }

    @Test
    fun `confirmation email warns that sessions were signed out`() {
        service(capturingSender).sendPasswordChangedConfirmation("ana@example.com", "Ana")

        val message = sent.single()
        assertEquals("Your Paw Motion AI password was changed", message.subject)
        assertTrue(message.text.contains("all previous sessions were signed out"))
        assertTrue(message.text.contains("Wasn't you?"))
    }

    @Test
    fun `html escapes the display name`() {
        service(capturingSender).sendResetLink("ana@example.com", "<script>alert(1)</script>", "raw-token-123")

        assertFalse(sent.single().html.contains("<script>"))
    }

    @Test
    fun `swallows provider failures so the reset flow is not broken`() {
        assertDoesNotThrow {
            service(failingSender).sendResetLink("ana@example.com", "Ana", "raw-token-123")
            service(failingSender).sendPasswordChangedConfirmation("ana@example.com", "Ana")
        }
    }
}
