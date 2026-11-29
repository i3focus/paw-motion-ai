package com.pawmotionai.identity.application.port.`in`

import com.pawmotionai.identity.application.dto.AuthResponseDto
import com.pawmotionai.identity.application.dto.ForgotPasswordCommand
import com.pawmotionai.identity.application.dto.ResetPasswordCommand
import com.pawmotionai.identity.application.dto.LoginCommand
import com.pawmotionai.identity.application.dto.OwnerResponseDto
import com.pawmotionai.identity.application.dto.RegisterOwnerCommand
import com.pawmotionai.identity.application.dto.RegisterPartnerCommand
import com.pawmotionai.identity.application.dto.UpdateProfileCommand
import java.util.UUID

interface AuthenticateOwnerUseCase {
    fun authenticate(command: LoginCommand): AuthResponseDto
}

interface AuthenticatePartnerUseCase {
    fun authenticate(command: LoginCommand): AuthResponseDto
}

interface GetCurrentOwnerUseCase {
    fun getCurrentOwner(ownerId: UUID): OwnerResponseDto
}

interface RegisterOwnerUseCase {
    fun register(command: RegisterOwnerCommand): AuthResponseDto
}

interface RegisterPartnerUseCase {
    fun register(command: RegisterPartnerCommand): AuthResponseDto
}

interface RequestPasswordResetUseCase {
    /** Anti-enumeration (ADR-0027): never reveals whether the email is registered. */
    fun requestReset(command: ForgotPasswordCommand)
}

interface ResetPasswordUseCase {
    fun resetPassword(command: ResetPasswordCommand)
}

interface UpdateProfileUseCase {
    fun update(accountId: UUID, command: UpdateProfileCommand): OwnerResponseDto
}

interface UpdateLocationUseCase {
    /** Null coordinates clear the stored location (the owner disappears from proximity features). */
    fun update(ownerId: UUID, latitude: Double?, longitude: Double?)
}
