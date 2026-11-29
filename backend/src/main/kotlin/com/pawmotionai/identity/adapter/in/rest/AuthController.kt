package com.pawmotionai.identity.adapter.`in`.rest

import com.pawmotionai.identity.application.dto.AuthResponseDto
import com.pawmotionai.identity.application.dto.ForgotPasswordCommand
import com.pawmotionai.identity.application.dto.LoginCommand
import com.pawmotionai.identity.application.dto.RegisterOwnerCommand
import com.pawmotionai.identity.application.dto.ResetPasswordCommand
import com.pawmotionai.identity.application.port.`in`.AuthenticateOwnerUseCase
import com.pawmotionai.identity.application.port.`in`.RegisterOwnerUseCase
import com.pawmotionai.identity.application.port.`in`.RequestPasswordResetUseCase
import com.pawmotionai.identity.application.port.`in`.ResetPasswordUseCase
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/auth")
class AuthController(
    private val registerOwnerUseCase: RegisterOwnerUseCase,
    private val authenticateOwnerUseCase: AuthenticateOwnerUseCase,
    private val requestPasswordResetUseCase: RequestPasswordResetUseCase,
    private val resetPasswordUseCase: ResetPasswordUseCase,
) {

    @PostMapping("/register")
    fun register(@Valid @RequestBody request: RegisterOwnerRequest): ResponseEntity<AuthResponseDto> {
        val response = registerOwnerUseCase.register(RegisterOwnerCommand(request.email, request.password, request.displayName))
        return ResponseEntity.status(HttpStatus.CREATED).body(response)
    }

    @PostMapping("/login")
    fun login(@Valid @RequestBody request: LoginRequest): ResponseEntity<AuthResponseDto> {
        val response = authenticateOwnerUseCase.authenticate(LoginCommand(request.email, request.password))
        return ResponseEntity.ok(response)
    }

    /**
     * ADR-0027 anti-enumeration: the body is identical whether or not the account exists, so this
     * endpoint never reveals which emails are registered. Partners are covered by the same endpoint
     * (both account types share the owners table and the same unique email space).
     */
    @PostMapping("/forgot-password")
    fun forgotPassword(@Valid @RequestBody request: ForgotPasswordRequest): ResponseEntity<Map<String, String>> {
        requestPasswordResetUseCase.requestReset(ForgotPasswordCommand(request.email))
        return ResponseEntity.ok(mapOf("message" to "If this email is registered, a reset link is on its way."))
    }

    @PostMapping("/reset-password")
    fun resetPassword(@Valid @RequestBody request: ResetPasswordRequest): ResponseEntity<Map<String, String>> {
        resetPasswordUseCase.resetPassword(ResetPasswordCommand(request.token, request.newPassword))
        return ResponseEntity.ok(mapOf("message" to "Password updated. Sign in with your new password."))
    }
}
