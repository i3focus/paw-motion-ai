package com.pawmotionai.identity.adapter.out.persistence

import com.pawmotionai.identity.domain.model.PasswordResetSubjectType
import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant
import java.util.UUID

@Entity
@Table(name = "password_reset_tokens")
class PasswordResetTokenJpaEntity(

    @Id
    var id: UUID,

    @Enumerated(EnumType.STRING)
    @Column(name = "subject_type", nullable = false, length = 16)
    var subjectType: PasswordResetSubjectType,

    @Column(name = "subject_id", nullable = false)
    var subjectId: UUID,

    @Column(name = "token_hash", nullable = false, length = 64)
    var tokenHash: String,

    @Column(name = "expires_at", nullable = false)
    var expiresAt: Instant,

    @Column(name = "created_at", nullable = false)
    var createdAt: Instant,

    @Column(name = "used_at")
    var usedAt: Instant? = null,

    @Column(nullable = false)
    var invalidated: Boolean = false,
)
