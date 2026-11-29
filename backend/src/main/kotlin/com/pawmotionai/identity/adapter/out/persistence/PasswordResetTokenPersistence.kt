package com.pawmotionai.identity.adapter.out.persistence

import com.pawmotionai.identity.application.port.out.PasswordResetTokenRepository
import com.pawmotionai.identity.domain.model.PasswordResetSubjectType
import com.pawmotionai.identity.domain.model.PasswordResetToken
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import org.springframework.stereotype.Repository
import java.time.Instant
import java.util.UUID

interface PasswordResetTokenJpaRepository : JpaRepository<PasswordResetTokenJpaEntity, UUID> {

    fun findByTokenHash(tokenHash: String): PasswordResetTokenJpaEntity?

    @Modifying
    @Query("UPDATE PasswordResetTokenJpaEntity t SET t.invalidated = true " +
        "WHERE t.subjectType = :subjectType AND t.subjectId = :subjectId AND t.usedAt IS NULL AND t.invalidated = false")
    fun invalidateActiveTokens(@Param("subjectType") subjectType: PasswordResetSubjectType, @Param("subjectId") subjectId: UUID): Int
}

@Repository
class PasswordResetTokenPersistenceAdapter(private val repository: PasswordResetTokenJpaRepository) : PasswordResetTokenRepository {

    override fun save(token: PasswordResetToken): PasswordResetToken {
        val entity = repository.findById(token.id).orElseGet {
            PasswordResetTokenJpaEntity(
                token.id, token.subjectType, token.subjectId, token.tokenHash,
                token.expiresAt, token.createdAt, token.usedAt, token.invalidated)
        }
        entity.usedAt = token.usedAt
        entity.invalidated = token.invalidated
        return toDomain(repository.saveAndFlush(entity))
    }

    override fun findByTokenHash(tokenHash: String): PasswordResetToken? =
        repository.findByTokenHash(tokenHash)?.let(::toDomain)

    override fun invalidateActiveTokens(subjectType: PasswordResetSubjectType, subjectId: UUID): Int =
        repository.invalidateActiveTokens(subjectType, subjectId)

    private fun toDomain(entity: PasswordResetTokenJpaEntity): PasswordResetToken =
        PasswordResetToken.reconstitute(
            entity.id, entity.subjectType, entity.subjectId, entity.tokenHash,
            entity.expiresAt, entity.createdAt, entity.usedAt, entity.invalidated)
}
