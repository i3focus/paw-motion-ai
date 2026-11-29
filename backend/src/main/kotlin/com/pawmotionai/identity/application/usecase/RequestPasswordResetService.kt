package com.pawmotionai.identity.application.usecase

import com.pawmotionai.configuration.RateLimitStore
import com.pawmotionai.identity.application.dto.ForgotPasswordCommand
import com.pawmotionai.identity.application.port.`in`.RequestPasswordResetUseCase
import com.pawmotionai.identity.application.port.out.OwnerRepository
import com.pawmotionai.identity.application.port.out.PasswordResetTokenRepository
import com.pawmotionai.identity.domain.exception.PasswordResetRateLimitException
import com.pawmotionai.identity.domain.model.PasswordResetSubjectType
import com.pawmotionai.identity.domain.model.PasswordResetToken
import com.pawmotionai.identity.domain.model.ResetTokenGenerator
import com.pawmotionai.notification.SendPasswordResetEmailUseCase
import com.pawmotionai.shared.LogSafe
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.util.UUID

/**
 * ADR-0027: issues a single-use opaque reset token (SHA-256 hash at rest, 30min TTL) and emails the link.
 * Anti-enumeration: the lookup outcome never leaves this service — unknown or disabled accounts silently
 * skip the send while the controller returns the identical 200 body. The per-email budget (3/hour) is
 * counted before the lookup, so the 429 it can raise never depends on account existence either.
 */
@Service
class RequestPasswordResetService(
    private val ownerRepository: OwnerRepository,
    private val resetTokenRepository: PasswordResetTokenRepository,
    private val sendPasswordResetEmail: SendPasswordResetEmailUseCase,
    private val clock: Clock = Clock.systemUTC(),
) : RequestPasswordResetUseCase {

    private val log = LoggerFactory.getLogger(RequestPasswordResetService::class.java)
    private val emailAttempts = RateLimitStore(EMAIL_WINDOW.toMillis(), MAX_TRACKED_KEYS)

    @Transactional
    override fun requestReset(command: ForgotPasswordCommand) {
        val email = command.email.trim().lowercase()
        val now = clock.instant()
        if (emailAttempts.hit(email, now.toEpochMilli()) > MAX_ATTEMPTS_PER_EMAIL) {
            throw PasswordResetRateLimitException()
        }
        val account = ownerRepository.findByEmailIgnoreCase(email)
        if (account == null || !account.isActive) {
            log.info("password reset requested for unknown or inactive email={}", LogSafe.email(email))
            return
        }
        val subjectType = PasswordResetSubjectType.of(account.role)
        resetTokenRepository.invalidateActiveTokens(subjectType, account.id)
        val rawToken = ResetTokenGenerator.generate()
        val token = PasswordResetToken.issue(UUID.randomUUID(), subjectType, account.id, ResetTokenGenerator.hash(rawToken), now)
        resetTokenRepository.save(token)
        sendPasswordResetEmail.sendResetLink(account.email, account.displayName, rawToken)
        log.info("password reset token issued for subject={}", account.id)
    }

    private companion object {
        const val MAX_ATTEMPTS_PER_EMAIL = 3
        val EMAIL_WINDOW: Duration = Duration.ofHours(1)
        const val MAX_TRACKED_KEYS = 10_000
    }
}
