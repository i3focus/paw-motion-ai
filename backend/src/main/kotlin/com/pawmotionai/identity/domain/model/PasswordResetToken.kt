package com.pawmotionai.identity.domain.model

import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Instant
import java.util.Base64
import java.util.UUID

enum class PasswordResetSubjectType {
    OWNER,
    PARTNER;

    companion object {
        fun of(role: OwnerRole): PasswordResetSubjectType =
            if (role == OwnerRole.PARTNER) PARTNER else OWNER
    }
}

/**
 * ADR-0027: an opaque 256-bit single-use reset token. Only the SHA-256 hash of the token is persisted —
 * a database leak never exposes active tokens. Issuing a new token invalidates the subject's previous ones.
 */
class PasswordResetToken private constructor(
    val id: UUID,
    val subjectType: PasswordResetSubjectType,
    val subjectId: UUID,
    val tokenHash: String,
    val expiresAt: Instant,
    val createdAt: Instant,
    usedAt: Instant?,
    invalidated: Boolean,
) {

    var usedAt: Instant? = usedAt
        private set
    var invalidated: Boolean = invalidated
        private set

    val isUsed: Boolean get() = usedAt != null

    fun isExpired(at: Instant): Boolean = !at.isBefore(expiresAt)

    fun isUsable(at: Instant): Boolean = !isUsed && !invalidated && !isExpired(at)

    fun markUsed(at: Instant) {
        this.usedAt = at
    }

    companion object {
        const val TTL_SECONDS: Long = 30 * 60

        fun issue(id: UUID, subjectType: PasswordResetSubjectType, subjectId: UUID, tokenHash: String, now: Instant): PasswordResetToken =
            PasswordResetToken(id, subjectType, subjectId, tokenHash, now.plusSeconds(TTL_SECONDS), now, null, false)

        fun reconstitute(id: UUID, subjectType: PasswordResetSubjectType, subjectId: UUID, tokenHash: String,
                         expiresAt: Instant, createdAt: Instant, usedAt: Instant?, invalidated: Boolean): PasswordResetToken =
            PasswordResetToken(id, subjectType, subjectId, tokenHash, expiresAt, createdAt, usedAt, invalidated)
    }
}

/** Generates opaque URL-safe tokens (CSPRNG, 256 bits) and derives the SHA-256 hash stored at rest. */
object ResetTokenGenerator {
    private val random = SecureRandom()
    private val encoder = Base64.getUrlEncoder().withoutPadding()

    fun generate(): String {
        val bytes = ByteArray(32)
        random.nextBytes(bytes)
        return encoder.encodeToString(bytes)
    }

    fun hash(token: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(token.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }
}
