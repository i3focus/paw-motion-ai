package com.pawmotionai.identity.domain.exception

import java.util.UUID

class InvalidCredentialsException : RuntimeException("Invalid credentials")

class OwnerAlreadyExistsException(email: String) : RuntimeException("Owner already exists for email: $email")

class OwnerNotFoundException(ownerId: UUID) : RuntimeException("Owner not found: $ownerId")

/** Raised when a reset token is unknown, expired, already used or invalidated. Mapped to a generic 400 (no oracle). */
class InvalidPasswordResetTokenException : RuntimeException("Invalid or expired password reset token")

/** Raised when the per-email forgot-password budget (ADR-0027: 3/hour) is exhausted. Mapped to 429. */
class PasswordResetRateLimitException : RuntimeException("Too many password reset requests")
