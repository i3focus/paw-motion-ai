package com.pawmotionai.identity.application.usecase

import com.pawmotionai.identity.application.dto.ResetPasswordCommand
import com.pawmotionai.identity.application.port.`in`.ResetPasswordUseCase
import com.pawmotionai.identity.application.port.out.OwnerRepository
import com.pawmotionai.identity.application.port.out.PasswordHasher
import com.pawmotionai.identity.application.port.out.PasswordResetTokenRepository
import com.pawmotionai.identity.domain.exception.InvalidPasswordResetTokenException
import com.pawmotionai.identity.domain.model.ResetTokenGenerator
import com.pawmotionai.notification.SendPasswordResetEmailUseCase
import com.pawmotionai.shared.LogSafe
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock

/**
 * ADR-0027: validates the opaque token (single-use, 30min TTL, not invalidated) and applies the new password.
 * The password change bumps the account's tokenVersion, which revokes every session issued before the reset.
 * A confirmation email ("wasn't you?") is sent after commit as a detection control.
 */
@Service
class ResetPasswordService(
    private val ownerRepository: OwnerRepository,
    private val resetTokenRepository: PasswordResetTokenRepository,
    private val passwordHasher: PasswordHasher,
    private val sendPasswordResetEmail: SendPasswordResetEmailUseCase,
    private val clock: Clock = Clock.systemUTC(),
) : ResetPasswordUseCase {

    private val log = LoggerFactory.getLogger(ResetPasswordService::class.java)

    @Transactional
    override fun resetPassword(command: ResetPasswordCommand) {
        val now = clock.instant()
        val token = resetTokenRepository.findByTokenHash(ResetTokenGenerator.hash(command.token.trim()))
            ?.takeIf { it.isUsable(now) }
            ?: throw InvalidPasswordResetTokenException()
        val account = ownerRepository.findById(token.subjectId)
            ?: throw InvalidPasswordResetTokenException()

        account.changePassword(passwordHasher.hash(command.newPassword))
        ownerRepository.save(account)
        token.markUsed(now)
        resetTokenRepository.save(token)
        sendPasswordResetEmail.sendPasswordChangedConfirmation(account.email, account.displayName)
        log.info("password reset completed for subject={} email={}", account.id, LogSafe.email(account.email))
    }
}
