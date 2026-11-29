package com.pawmotionai.identity.application.usecase

import com.pawmotionai.identity.application.dto.ForgotPasswordCommand
import com.pawmotionai.identity.application.dto.ResetPasswordCommand
import com.pawmotionai.identity.application.port.out.OwnerRepository
import com.pawmotionai.identity.application.port.out.PasswordHasher
import com.pawmotionai.identity.application.port.out.PasswordResetTokenRepository
import com.pawmotionai.identity.domain.exception.InvalidPasswordResetTokenException
import com.pawmotionai.identity.domain.exception.PasswordResetRateLimitException
import com.pawmotionai.identity.domain.model.Owner
import com.pawmotionai.identity.domain.model.PasswordResetSubjectType
import com.pawmotionai.identity.domain.model.PasswordResetToken
import com.pawmotionai.identity.domain.model.ResetTokenGenerator
import com.pawmotionai.notification.SendPasswordResetEmailUseCase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

private class FakeOwnerRepository : OwnerRepository {
    val owners = mutableMapOf<UUID, Owner>()

    override fun save(owner: Owner): Owner {
        owners[owner.id] = owner
        return owner
    }

    override fun findById(id: UUID): Owner? = owners[id]

    override fun findByEmailIgnoreCase(email: String): Owner? = owners.values.firstOrNull { it.email.equals(email, ignoreCase = true) }

    override fun existsByEmailIgnoreCase(email: String): Boolean = findByEmailIgnoreCase(email) != null
}

private class FakeResetTokenRepository : PasswordResetTokenRepository {
    val tokens = mutableMapOf<UUID, PasswordResetToken>()
    val invalidations = mutableListOf<Pair<PasswordResetSubjectType, UUID>>()

    override fun save(token: PasswordResetToken): PasswordResetToken {
        tokens[token.id] = token
        return token
    }

    override fun findByTokenHash(tokenHash: String): PasswordResetToken? = tokens.values.firstOrNull { it.tokenHash == tokenHash }

    override fun invalidateActiveTokens(subjectType: PasswordResetSubjectType, subjectId: UUID): Int {
        invalidations += subjectType to subjectId
        val active = tokens.values.filter { it.subjectType == subjectType && it.subjectId == subjectId && it.usedAt == null && !it.invalidated }
        active.forEach { tokens[it.id] = PasswordResetToken.reconstitute(it.id, it.subjectType, it.subjectId, it.tokenHash, it.expiresAt, it.createdAt, it.usedAt, true) }
        return active.size
    }
}

private class FakeResetEmail : SendPasswordResetEmailUseCase {
    data class ResetCall(val email: String, val displayName: String, val rawToken: String)

    val resetCalls = mutableListOf<ResetCall>()
    val confirmations = mutableListOf<String>()

    override fun sendResetLink(email: String, displayName: String, rawToken: String) {
        resetCalls += ResetCall(email, displayName, rawToken)
    }

    override fun sendPasswordChangedConfirmation(email: String, displayName: String) {
        confirmations += email
    }
}

private class FakePasswordHasher : PasswordHasher {
    override fun hash(rawPassword: String): String = "hashed:$rawPassword"
    override fun matches(rawPassword: String, encodedPassword: String): Boolean = encodedPassword == hash(rawPassword)
}

class RequestPasswordResetServiceTest {

    private val now: Instant = Instant.parse("2026-11-27T12:00:00Z")
    private val clock: Clock = Clock.fixed(now, ZoneOffset.UTC)

    private fun owner(email: String, registeredAt: Instant = now): Owner =
        Owner.register(UUID.randomUUID(), email, "hash", "Ana", registeredAt)

    @Test
    fun `issues token and emails link for a registered active account`() {
        val owners = FakeOwnerRepository()
        val tokens = FakeResetTokenRepository()
        val emails = FakeResetEmail()
        val account = owner("ana@example.com")
        owners.save(account)

        RequestPasswordResetService(owners, tokens, emails, clock).requestReset(ForgotPasswordCommand("  Ana@Example.COM  "))

        assertEquals(1, emails.resetCalls.size)
        val call = emails.resetCalls.single()
        assertEquals("ana@example.com", call.email)
        assertEquals("Ana", call.displayName)
        assertEquals(1, tokens.tokens.size)
        assertEquals(listOf(PasswordResetSubjectType.OWNER to account.id), tokens.invalidations)
    }

    @Test
    fun `stored token keeps only the sha-256 hash, never the raw token`() {
        val owners = FakeOwnerRepository()
        val tokens = FakeResetTokenRepository()
        val emails = FakeResetEmail()
        owners.save(owner("ana@example.com"))

        RequestPasswordResetService(owners, tokens, emails, clock).requestReset(ForgotPasswordCommand("ana@example.com"))

        val saved = tokens.tokens.values.single()
        val rawToken = emails.resetCalls.single().rawToken
        assertEquals(ResetTokenGenerator.hash(rawToken), saved.tokenHash)
        assertNotEquals(rawToken, saved.tokenHash)
        assertEquals(now.plusSeconds(PasswordResetToken.TTL_SECONDS), saved.expiresAt)
    }

    @Test
    fun `unknown email sends nothing and stores nothing but does not throw`() {
        val owners = FakeOwnerRepository()
        val tokens = FakeResetTokenRepository()
        val emails = FakeResetEmail()

        RequestPasswordResetService(owners, tokens, emails, clock).requestReset(ForgotPasswordCommand("ghost@example.com"))

        assertTrue(tokens.tokens.isEmpty())
        assertTrue(emails.resetCalls.isEmpty())
    }

    @Test
    fun `fourth request within an hour is rate limited even for unknown emails`() {
        val service = RequestPasswordResetService(FakeOwnerRepository(), FakeResetTokenRepository(), FakeResetEmail(), clock)

        repeat(3) { service.requestReset(ForgotPasswordCommand("someone@example.com")) }
        assertThrows(PasswordResetRateLimitException::class.java) {
            service.requestReset(ForgotPasswordCommand("someone@example.com"))
        }
    }

    @Test
    fun `rate limit is keyed by email so other emails are unaffected`() {
        val service = RequestPasswordResetService(FakeOwnerRepository(), FakeResetTokenRepository(), FakeResetEmail(), clock)

        repeat(3) { service.requestReset(ForgotPasswordCommand("first@example.com")) }
        service.requestReset(ForgotPasswordCommand("second@example.com"))
    }
}

class ResetPasswordServiceTest {

    private val now: Instant = Instant.parse("2026-11-27T12:00:00Z")
    private val clock: Clock = Clock.fixed(now, ZoneOffset.UTC)

    private fun fixture(): Pair<FakeOwnerRepository, FakeResetTokenRepository> = FakeOwnerRepository() to FakeResetTokenRepository()

    private fun service(owners: FakeOwnerRepository, tokens: FakeResetTokenRepository, emails: FakeResetEmail) =
        ResetPasswordService(owners, tokens, FakePasswordHasher(), emails, clock)

    @Test
    fun `valid token resets password, bumps tokenVersion and consumes the token`() {
        val (owners, tokens) = fixture()
        val emails = FakeResetEmail()
        val account = owners.save(Owner.register(UUID.randomUUID(), "ana@example.com", "old-hash", "Ana", now.minusSeconds(3600)))
        val rawToken = "raw-token"
        tokens.save(PasswordResetToken.issue(UUID.randomUUID(), PasswordResetSubjectType.OWNER, account.id,
            ResetTokenGenerator.hash(rawToken), now.minusSeconds(60)))

        service(owners, tokens, emails).resetPassword(ResetPasswordCommand(rawToken, "NewPass1!"))

        val updated = owners.findById(account.id)!!
        assertEquals("hashed:NewPass1!", updated.passwordHash)
        assertEquals(1, updated.tokenVersion)
        assertTrue(tokens.tokens.values.single().isUsed)
        assertEquals(listOf("ana@example.com"), emails.confirmations)
    }

    @Test
    fun `unknown token hash is rejected`() {
        val (owners, tokens) = fixture()

        assertThrows(InvalidPasswordResetTokenException::class.java) {
            service(owners, tokens, FakeResetEmail()).resetPassword(ResetPasswordCommand("raw-token", "NewPass1!"))
        }
    }

    @Test
    fun `expired token is rejected`() {
        val (owners, tokens) = fixture()
        val account = owners.save(Owner.register(UUID.randomUUID(), "ana@example.com", "old-hash", "Ana", now.minusSeconds(3600)))
        tokens.save(PasswordResetToken.issue(UUID.randomUUID(), PasswordResetSubjectType.OWNER, account.id,
            ResetTokenGenerator.hash("raw-token"), now.minusSeconds(31 * 60)))

        assertThrows(InvalidPasswordResetTokenException::class.java) {
            service(owners, tokens, FakeResetEmail()).resetPassword(ResetPasswordCommand("raw-token", "NewPass1!"))
        }
    }

    @Test
    fun `already used token is rejected`() {
        val (owners, tokens) = fixture()
        val account = owners.save(Owner.register(UUID.randomUUID(), "ana@example.com", "old-hash", "Ana", now.minusSeconds(3600)))
        val token = PasswordResetToken.issue(UUID.randomUUID(), PasswordResetSubjectType.OWNER, account.id,
            ResetTokenGenerator.hash("raw-token"), now.minusSeconds(60))
        token.markUsed(now.minusSeconds(30))
        tokens.save(token)

        assertThrows(InvalidPasswordResetTokenException::class.java) {
            service(owners, tokens, FakeResetEmail()).resetPassword(ResetPasswordCommand("raw-token", "NewPass1!"))
        }
    }

    @Test
    fun `invalidated token is rejected`() {
        val (owners, tokens) = fixture()
        val account = owners.save(Owner.register(UUID.randomUUID(), "ana@example.com", "old-hash", "Ana", now.minusSeconds(3600)))
        tokens.save(PasswordResetToken.reconstitute(UUID.randomUUID(), PasswordResetSubjectType.OWNER, account.id,
            ResetTokenGenerator.hash("raw-token"), now.plusSeconds(1000), now.minusSeconds(60), null, true))

        assertThrows(InvalidPasswordResetTokenException::class.java) {
            service(owners, tokens, FakeResetEmail()).resetPassword(ResetPasswordCommand("raw-token", "NewPass1!"))
        }
    }
}
