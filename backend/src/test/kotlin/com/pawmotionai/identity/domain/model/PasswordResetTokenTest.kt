package com.pawmotionai.identity.domain.model

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

class PasswordResetTokenTest {

    private val now: Instant = Instant.parse("2026-11-27T12:00:00Z")

    @Test
    fun `freshly issued token is usable for 30 minutes`() {
        val token = PasswordResetToken.issue(UUID.randomUUID(), PasswordResetSubjectType.OWNER, UUID.randomUUID(), "hash", now)

        assertTrue(token.isUsable(now))
        assertTrue(token.isUsable(now.plusSeconds(29 * 60)))
        assertFalse(token.isUsable(now.plusSeconds(30 * 60)))
        assertEquals(now.plusSeconds(30 * 60), token.expiresAt)
    }

    @Test
    fun `used token is no longer usable`() {
        val token = PasswordResetToken.issue(UUID.randomUUID(), PasswordResetSubjectType.OWNER, UUID.randomUUID(), "hash", now)
        token.markUsed(now.plusSeconds(60))

        assertTrue(token.isUsed)
        assertFalse(token.isUsable(now.plusSeconds(61)))
    }

    @Test
    fun `invalidated token is no longer usable`() {
        val token = PasswordResetToken.reconstitute(
            UUID.randomUUID(), PasswordResetSubjectType.PARTNER, UUID.randomUUID(), "hash",
            now.plusSeconds(1800), now, null, true)

        assertFalse(token.isUsable(now))
    }

    @Test
    fun `generator produces unique url-safe 256-bit tokens`() {
        val first = ResetTokenGenerator.generate()
        val second = ResetTokenGenerator.generate()

        assertNotEquals(first, second)
        assertTrue(first.matches(Regex("[A-Za-z0-9_-]{43}")), "token must be base64url without padding: $first")
    }

    @Test
    fun `hash is the lowercase hex sha-256 of the token`() {
        // sha256("test") — well-known vector
        assertEquals(
            "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
            ResetTokenGenerator.hash("test"))
        assertEquals(64, ResetTokenGenerator.hash(ResetTokenGenerator.generate()).length)
    }

    @Test
    fun `subject type derives partner from role`() {
        assertEquals(PasswordResetSubjectType.PARTNER, PasswordResetSubjectType.of(OwnerRole.PARTNER))
        assertEquals(PasswordResetSubjectType.OWNER, PasswordResetSubjectType.of(OwnerRole.OWNER))
        assertEquals(PasswordResetSubjectType.OWNER, PasswordResetSubjectType.of(OwnerRole.ADMIN))
    }
}
