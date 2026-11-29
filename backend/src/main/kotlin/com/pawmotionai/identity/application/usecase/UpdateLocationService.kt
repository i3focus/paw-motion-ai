package com.pawmotionai.identity.application.usecase

import com.pawmotionai.identity.application.port.`in`.UpdateLocationUseCase
import com.pawmotionai.shared.BadRequestException
import org.slf4j.LoggerFactory
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.util.UUID

/**
 * Stores the owner's approximate position (PostGIS geography). Pets surface on the map and in nearby
 * discovery through the OWNER location — never the exact address: every consumer rounds distances and
 * the map pins are snapped to a coarse grid. Null coordinates clear the location entirely.
 */
@Service
class UpdateLocationService(private val jdbc: JdbcClient) : UpdateLocationUseCase {

    private val log = LoggerFactory.getLogger(UpdateLocationService::class.java)

    @Transactional
    override fun update(ownerId: UUID, latitude: Double?, longitude: Double?) {
        if ((latitude == null) != (longitude == null)) {
            throw BadRequestException("latitude and longitude must be provided together")
        }
        if (latitude == null) {
            jdbc.sql("UPDATE owners SET location = NULL, updated_at = now() WHERE id = :id")
                .param("id", ownerId).update()
            log.info("owner location cleared owner={}", ownerId)
            return
        }
        if (latitude !in -90.0..90.0 || longitude!! !in -180.0..180.0) {
            throw BadRequestException("latitude/longitude out of range")
        }
        if (!latitude.isFinite() || !longitude.isFinite()) {
            throw BadRequestException("latitude/longitude must be finite numbers")
        }
        val updated = jdbc.sql(
            "UPDATE owners SET location = ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, updated_at = now() WHERE id = :id",
        ).param("lat", latitude).param("lng", longitude).param("id", ownerId).update()
        if (updated == 0) throw BadRequestException("Owner not found")
        log.info("owner location updated owner={}", ownerId)
    }
}
