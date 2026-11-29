package com.pawmotionai.pet.application.usecase

import com.pawmotionai.pet.application.dto.CreatePetCommand
import com.pawmotionai.pet.application.dto.PetResponseDto
import com.pawmotionai.pet.application.dto.UpdatePetCommand
import com.pawmotionai.pet.application.port.`in`.CreatePetUseCase
import com.pawmotionai.pet.application.port.`in`.GetPetUseCase
import com.pawmotionai.pet.application.port.`in`.ListPetsUseCase
import com.pawmotionai.pet.application.port.`in`.UpdatePetUseCase
import com.pawmotionai.configuration.CacheNames
import com.pawmotionai.pet.application.port.out.PetRepository
import com.pawmotionai.pet.domain.exception.InvalidPetException
import com.pawmotionai.pet.domain.exception.PetNotFoundException
import com.pawmotionai.pet.domain.model.Pet
import com.pawmotionai.pet.domain.model.PetSize
import com.pawmotionai.pet.domain.model.PetSpecies
import com.pawmotionai.shared.ConflictException
import com.pawmotionai.shared.UrlValidation
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.cache.annotation.CacheEvict
import org.springframework.cache.annotation.Cacheable
import org.springframework.cache.annotation.Caching
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.util.UUID

internal object PetParser {

    fun parseSpecies(value: String?): PetSpecies =
        value?.let { runCatching { PetSpecies.valueOf(it.trim().uppercase()) }.getOrNull() }
            ?: throw InvalidPetException("Unsupported pet species: $value")

    fun parseSize(value: String?): PetSize =
        value?.let { runCatching { PetSize.valueOf(it.trim().uppercase()) }.getOrNull() }
            ?: throw InvalidPetException("Unsupported pet size: $value")

    fun trimToNull(value: String?): String? = value?.trim()?.ifEmpty { null }
}

@Service
class CreatePetService(
    private val petRepository: PetRepository,
    @Value("\${app.limits.mode:enforce}") private val limitsMode: String,
    @Value("\${app.limits.max-pets-per-owner:10}") private val maxPetsPerOwner: Int,
) : CreatePetUseCase {

    private val log = LoggerFactory.getLogger(CreatePetService::class.java)

    @CacheEvict(cacheNames = [CacheNames.PETS_BY_OWNER], key = "#command.ownerId.toString()")
    @Transactional
    override fun createPet(command: CreatePetCommand): PetResponseDto {
        enforcePetLimit(command.ownerId)
        val pet = Pet.create(
            UUID.randomUUID(),
            command.ownerId,
            command.name.trim(),
            PetParser.parseSpecies(command.species),
            PetParser.trimToNull(command.breed),
            command.birthDate,
            PetParser.parseSize(command.size),
            PetParser.trimToNull(command.activityPreference),
            Instant.now(),
            validateMediaOrHttpUrl("avatarUrl", command.avatarUrl),
            validateMediaOrHttpUrl("coverUrl", command.coverUrl),
            PetParser.trimToNull(command.bio))
        return PetResponseDto.from(petRepository.save(pet))
    }

    /** C18: serialized per owner (row lock) so concurrent creations cannot pass the cap. `off` skips; `shadow` only logs. */
    private fun enforcePetLimit(ownerId: UUID) {
        if (limitsMode == "off") return
        petRepository.lockOwner(ownerId)
        if (petRepository.countActiveByOwnerId(ownerId) < maxPetsPerOwner) return
        if (limitsMode == "enforce") throw ConflictException("Pet limit reached ($maxPetsPerOwner per owner)")
        log.warn("pet cap would be exceeded owner={} cap={}", ownerId, maxPetsPerOwner)
    }
}

@Service
class GetPetService(private val petRepository: PetRepository) : GetPetUseCase {

    @Cacheable(cacheNames = [CacheNames.PET], key = "#ownerId.toString() + ':' + #petId.toString()")
    @Transactional(readOnly = true)
    override fun getPet(ownerId: UUID, petId: UUID): PetResponseDto =
        petRepository.findById(petId)
            ?.takeIf { it.ownerId == ownerId }
            ?.let(PetResponseDto::from)
            ?: throw PetNotFoundException(petId)
}

@Service
class ListPetsService(private val petRepository: PetRepository) : ListPetsUseCase {

    @Cacheable(cacheNames = [CacheNames.PETS_BY_OWNER], key = "#ownerId.toString()")
    @Transactional(readOnly = true)
    override fun listPets(ownerId: UUID): List<PetResponseDto> =
        petRepository.findByOwnerIdOrderByCreatedAtDesc(ownerId).map(PetResponseDto::from)
}

private fun validateMediaOrHttpUrl(field: String, value: String?): String? =
    if (value == null) null else UrlValidation.requireHttpUrlOrMediaPath(field, value)

private fun preservedProfileValue(current: String?, incoming: String?): String? =
    if (incoming == null) current else validateMediaOrHttpUrl("profile media", incoming)

@Service
class UpdatePetService(private val petRepository: PetRepository) : UpdatePetUseCase {

    @Caching(
        evict = [
            CacheEvict(cacheNames = [CacheNames.PET], key = "#command.ownerId.toString() + ':' + #command.petId.toString()"),
            CacheEvict(cacheNames = [CacheNames.PETS_BY_OWNER], key = "#command.ownerId.toString()"),
            CacheEvict(cacheNames = [CacheNames.HEALTH_PASSPORT], key = "#command.ownerId.toString() + ':' + #command.petId.toString()"),
            CacheEvict(cacheNames = [CacheNames.PET_PROFILE], key = "#command.ownerId.toString() + ':' + #command.petId.toString()"),
        ],
    )
    @Transactional
    override fun updatePet(command: UpdatePetCommand): PetResponseDto {
        val pet = petRepository.findById(command.petId)
            ?.takeIf { it.ownerId == command.ownerId }
            ?: throw PetNotFoundException(command.petId)

        pet.updateDetails(
            command.name,
            PetParser.parseSpecies(command.species),
            PetParser.trimToNull(command.breed),
            command.birthDate,
            PetParser.parseSize(command.size),
            PetParser.trimToNull(command.activityPreference))
        pet.updateProfileDetails(
            preservedProfileValue(pet.avatarUrl, command.avatarUrl),
            preservedProfileValue(pet.coverUrl, command.coverUrl),
            if (command.bio == null) pet.bio else PetParser.trimToNull(command.bio))

        return PetResponseDto.from(petRepository.save(pet))
    }
}
