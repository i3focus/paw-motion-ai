package com.pawmotionai.map

import com.pawmotionai.engagement.EngagementService
import com.pawmotionai.feed.application.FeedService
import com.pawmotionai.media.MediaService
import com.pawmotionai.notification.NotificationType
import com.pawmotionai.notification.Notifier
import com.pawmotionai.shared.BadRequestException
import com.pawmotionai.shared.ConflictException
import com.pawmotionai.shared.ForbiddenException
import com.pawmotionai.shared.MediaUrls
import com.pawmotionai.shared.NotFoundException
import com.pawmotionai.shared.PageRequest
import com.pawmotionai.shared.PageResponse
import com.pawmotionai.shared.PetAccess
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Duration
import java.time.Instant
import java.util.UUID

@Service
class MapService(
    private val jdbc: JdbcClient,
    private val petAccess: PetAccess,
    private val media: MediaService,
    private val engagement: EngagementService,
    private val notifier: Notifier,
    @Value("\${app.playdate.invite-mode:enforce}") private val inviteMode: String,
    @Value("\${app.playdate.invite-dedup-window:24h}") private val inviteDedupWindow: Duration,
    @Value("\${app.playdate.max-invite-notifications-per-day:50}") private val maxInviteNotificationsPerDay: Int,
    @Value("\${app.lost-pet.mode:enforce}") private val lostPetMode: String,
    @Value("\${app.lost-pet.fanout-cooldown:6h}") private val fanoutCooldown: Duration,
    @Value("\${app.lost-pet.max-alerts-per-day:10}") private val maxAlertsPerDay: Int,
    @Value("\${app.lost-pet.max-active-alerts-per-owner:5}") private val maxActiveAlertsPerOwner: Int,
    @Value("\${app.lost-pet.max-sightings-per-alert:20}") private val maxSightingsPerAlert: Int,
    @Value("\${app.lost-pet.max-sightings-per-reporter:3}") private val maxSightingsPerReporter: Int,
    @Value("\${app.lost-pet.sighting-max-age:7d}") private val sightingMaxAge: Duration,
    @Value("\${app.lost-pet.sighting-max-distance-meters:0}") private val sightingMaxDistanceMeters: Double,
) {

    private val log = LoggerFactory.getLogger(MapService::class.java)

    companion object {
        private const val LOCATION_GRID_DEGREES = 0.005
        const val MAX_RADIUS_M = 50_000
        private const val POINT = "ST_SetSRID(ST_MakePoint(CAST(:lng AS float8), CAST(:lat AS float8)), 4326)::geography"
        private const val PLACE_SELECT = """
            SELECT pl.id, pl.name, pl.category, ST_Y(pl.location::geometry) AS lat, ST_X(pl.location::geometry) AS lng,
                   ST_Distance(pl.location, $POINT) AS distance, pl.address, pl.description, pl.rating, pl.rating_count,
                   pl.partner_id, COALESCE(pp.verified, FALSE) AS verified,
                   (SELECT COUNT(*) FROM check_ins c WHERE c.place_id = pl.id AND c.created_at > now() - interval '1 day') AS check_ins_today
            FROM places pl LEFT JOIN partner_profiles pp ON pp.partner_id = pl.partner_id
        """
    }

    @Transactional(readOnly = true)
    fun nearbyPlaces(lat: Double, lng: Double, radius: Int?, categories: Set<PlaceCategory>, query: String?, page: PageRequest): PageResponse<PlaceDto> {
        FeedService.validateCoordinates(lat, lng)
        val rows = jdbc.sql(
            """
            $PLACE_SELECT
            WHERE ST_DWithin(pl.location, $POINT, :radius)
              AND (:allCategories OR pl.category IN (:categories))
              AND (CAST(:q AS text) IS NULL OR pl.name ILIKE '%' || CAST(:q AS text) || '%')
            ORDER BY distance ASC, pl.id
            LIMIT :limit OFFSET :offset
            """,
        ).param("lat", lat).param("lng", lng).param("radius", (radius ?: 5000).coerceIn(100, MAX_RADIUS_M))
            .param("allCategories", categories.isEmpty())
            .param("categories", categories.ifEmpty { setOf(PlaceCategory.OTHER) }.map { it.name })
            .param("q", query?.trim()?.take(80)?.ifEmpty { null })
            .param("limit", page.limit).param("offset", page.offset)
            .query { rs, _ -> place(rs) }.list()
        return PageResponse.of(rows, page.page, page.size)
    }

    @Transactional(readOnly = true)
    fun place(placeId: UUID, lat: Double?, lng: Double?): PlaceDto {
        FeedService.validateCoordinates(lat, lng)
        return jdbc.sql("$PLACE_SELECT WHERE pl.id = :id").param("id", placeId).param("lat", lat).param("lng", lng)
            .query { rs, _ -> place(rs) }.optional().orElseThrow { NotFoundException("Place not found") }
    }

    @Transactional
    fun checkIn(ownerId: UUID, placeId: UUID, petId: UUID): CheckInDto {
        petAccess.requireOwnedActivePet(ownerId, petId)
        if (jdbc.sql("SELECT COUNT(*) FROM places WHERE id = :id").param("id", placeId).query(Long::class.java).single() == 0L) {
            throw NotFoundException("Place not found")
        }
        val recent = jdbc.sql("SELECT COUNT(*) FROM check_ins WHERE place_id = :place AND pet_id = :pet AND created_at > now() - interval '1 hour'")
            .param("place", placeId).param("pet", petId).query(Long::class.java).single()
        if (recent > 0) throw ConflictException("Already checked in here within the last hour")
        val id = UUID.randomUUID()
        val now = Instant.now()
        jdbc.sql("INSERT INTO check_ins (id, place_id, owner_id, pet_id, created_at) VALUES (:id, :place, :owner, :pet, :now)")
            .param("id", id).param("place", placeId).param("owner", ownerId).param("pet", petId).param("now", Timestamp.from(now)).update()
        engagement.recordCheckIn(id, ownerId, petId)
        return CheckInDto(id, placeId, petId, now)
    }

    @Transactional
    fun createLostPetAlert(ownerId: UUID, request: CreateLostPetAlertRequest): LostPetAlertDto {
        petAccess.requireOwnedActivePet(ownerId, request.petId!!)
        request.photoMediaId?.let { if (!media.ownsAll(ownerId, listOf(it))) throw ForbiddenException("Photo must be uploaded by the owner") }
        if (request.lastSeenAt!!.isAfter(Instant.now().plusSeconds(300))) throw BadRequestException("lastSeenAt cannot be in the future")
        val active = jdbc.sql("SELECT COUNT(*) FROM lost_pet_alerts WHERE pet_id = :pet AND status = 'ACTIVE'").param("pet", request.petId)
            .query(Long::class.java).single()
        if (active > 0) throw ConflictException("This pet already has an active alert")
        val fanout = checkAlertLimits(ownerId, request.petId)
        val id = UUID.randomUUID()
        jdbc.sql(
            """
            INSERT INTO lost_pet_alerts (id, pet_id, owner_id, photo_media_id, description, contact_phone, last_seen_location,
                                         last_seen_at, radius_m, status, created_at, fanout_sent_at)
            VALUES (:id, :pet, :owner, :photo, :description, :phone, $POINT, :seen, :radius, 'ACTIVE', now(), CASE WHEN :fanout THEN now() END)
            """,
        ).param("id", id).param("pet", request.petId).param("owner", ownerId).param("photo", request.photoMediaId)
            .param("description", request.description!!.trim()).param("phone", request.contactPhone?.trim()?.ifEmpty { null })
            .param("lat", request.latitude).param("lng", request.longitude).param("seen", Timestamp.from(request.lastSeenAt))
            .param("radius", request.radiusMeters ?: 3000).param("fanout", fanout).update()
        if (fanout) {
            val petName = jdbc.sql("SELECT name FROM pets WHERE id = :id").param("id", request.petId).query(String::class.java).single()
            notifier.notifyNearby(ownerId, request.latitude!!, request.longitude!!, request.radiusMeters ?: 3000, NotificationType.LOST_PET,
                "Lost pet near you: $petName", request.description!!.trim().take(120), mapOf("alertId" to id.toString()))
        } else {
            log.info("lost pet fan-out skipped (cooldown) alert={} pet={}", id, request.petId)
        }
        log.info("lost pet alert created alert={} pet={}", id, request.petId)
        return alert(id, null, null)
    }

    /**
     * C8/C18: serializes alert creation per owner (row lock) so the caps hold under concurrency, enforces the daily and
     * active-alert caps (409) and returns whether this alert may fan out (no fan-out for the same pet inside the cooldown).
     * `shadow` only logs the excess and keeps the legacy fan-out; `off` is the legacy behavior.
     */
    private fun checkAlertLimits(ownerId: UUID, petId: UUID): Boolean {
        if (lostPetMode == "off") return true
        jdbc.sql("SELECT id FROM owners WHERE id = :id FOR UPDATE").param("id", ownerId).query(UUID::class.java).optional()
        val active = jdbc.sql("SELECT COUNT(*) FROM lost_pet_alerts WHERE owner_id = :owner AND status = 'ACTIVE'")
            .param("owner", ownerId).query(Long::class.java).single()
        val today = jdbc.sql("SELECT COUNT(*) FROM lost_pet_alerts WHERE owner_id = :owner AND created_at > now() - interval '1 day'")
            .param("owner", ownerId).query(Long::class.java).single()
        val overActive = active >= maxActiveAlertsPerOwner
        val overDaily = today >= maxAlertsPerDay
        if (overActive || overDaily) {
            if (lostPetMode == "enforce") {
                throw ConflictException(if (overActive) "Active lost pet alert limit reached" else "Daily lost pet alert limit reached")
            }
            log.warn("lost pet alert cap would be exceeded owner={} active={} today={}", ownerId, active, today)
        }
        val recentFanout = jdbc.sql("SELECT COUNT(*) FROM lost_pet_alerts WHERE pet_id = :pet AND fanout_sent_at > :since")
            .param("pet", petId).param("since", Timestamp.from(Instant.now().minus(fanoutCooldown))).query(Long::class.java).single() > 0
        if (recentFanout && lostPetMode != "enforce") log.warn("lost pet fan-out would be skipped (cooldown) pet={}", petId)
        return !(recentFanout && lostPetMode == "enforce")
    }

    @Transactional(readOnly = true)
    fun nearbyLostPets(lat: Double, lng: Double): List<LostPetAlertDto> {
        FeedService.validateCoordinates(lat, lng)
        return jdbc.sql(
            "${alertSelect()} WHERE a.status = 'ACTIVE' AND ST_DWithin(a.last_seen_location, $POINT, GREATEST(a.radius_m, 5000)) ORDER BY distance LIMIT 50",
        ).param("lat", lat).param("lng", lng).query { rs, _ -> alertRow(rs) }.list()
    }

    /**
     * C23: `seenAt` must be in [now - max-age, now + 5min] (400); optional max distance to the alert (400); caps per alert and
     * per (alert, reporter) (409). The alert row is locked (FOR UPDATE) so the counts hold under concurrent reports.
     * `shadow` only logs; `off` is the legacy behavior.
     */
    @Transactional
    fun reportSighting(reporterId: UUID, alertId: UUID, request: SightingRequest) {
        val now = Instant.now()
        val seenAt = request.seenAt!!
        val outOfWindow = seenAt.isAfter(now.plusSeconds(300)) || seenAt.isBefore(now.minus(sightingMaxAge))
        if (outOfWindow) {
            if (lostPetMode == "enforce") throw BadRequestException("seenAt must be within the last ${sightingMaxAge.toDays()} days and not in the future")
            if (lostPetMode == "shadow") log.warn("sighting seenAt outside window would be refused alert={} reporter={}", alertId, reporterId)
        }
        val distance = jdbc.sql(
            "SELECT ST_Distance(last_seen_location, $POINT) FROM lost_pet_alerts WHERE id = :alert AND status = 'ACTIVE' FOR UPDATE",
        ).param("alert", alertId).param("lat", request.latitude).param("lng", request.longitude)
            .query(Double::class.java).optional().orElseThrow { NotFoundException("Active alert not found") }
        if (lostPetMode != "off") {
            if (sightingMaxDistanceMeters > 0 && distance > sightingMaxDistanceMeters) {
                if (lostPetMode == "enforce") throw BadRequestException("Sighting is too far from the alert")
                log.warn("sighting too far would be refused alert={} reporter={} distance={}", alertId, reporterId, distance)
            }
            val perAlert = jdbc.sql("SELECT COUNT(*) FROM lost_pet_sightings WHERE alert_id = :alert").param("alert", alertId)
                .query(Long::class.java).single()
            val perReporter = jdbc.sql("SELECT COUNT(*) FROM lost_pet_sightings WHERE alert_id = :alert AND reporter_owner_id = :reporter")
                .param("alert", alertId).param("reporter", reporterId).query(Long::class.java).single()
            val overAlert = perAlert >= maxSightingsPerAlert
            val overReporter = perReporter >= maxSightingsPerReporter
            if (overAlert || overReporter) {
                if (lostPetMode == "enforce") {
                    throw ConflictException(if (overAlert) "Sighting limit reached for this alert" else "Sighting limit reached for this reporter")
                }
                log.warn("sighting cap would be exceeded alert={} reporter={} perAlert={} perReporter={}", alertId, reporterId, perAlert, perReporter)
            }
        }
        jdbc.sql(
            """
            INSERT INTO lost_pet_sightings (id, alert_id, reporter_owner_id, location, seen_at, note, created_at)
            VALUES (:id, :alert, :reporter, $POINT, :seen, :note, now())
            """,
        ).param("id", UUID.randomUUID()).param("reporter", reporterId).param("lat", request.latitude).param("lng", request.longitude)
            .param("seen", Timestamp.from(seenAt)).param("note", request.note?.trim()?.ifEmpty { null }).param("alert", alertId).update()
    }

    @Transactional
    fun resolveAlert(ownerId: UUID, alertId: UUID, found: Boolean): LostPetAlertDto {
        val owner = jdbc.sql("SELECT owner_id FROM lost_pet_alerts WHERE id = :id AND status = 'ACTIVE'").param("id", alertId)
            .query(UUID::class.java).optional().orElseThrow { NotFoundException("Active alert not found") }
        if (owner != ownerId) throw ForbiddenException("Only the owner can resolve this alert")
        jdbc.sql("UPDATE lost_pet_alerts SET status = :status, resolved_at = now() WHERE id = :id")
            .param("status", if (found) "FOUND" else "CANCELLED").param("id", alertId).update()
        return alert(alertId, null, null)
    }

    @Transactional
    fun createPlaydate(ownerId: UUID, request: CreatePlaydateRequest): PlaydateDto {
        val petId = request.petId!!
        petAccess.requireOwnedActivePet(ownerId, petId)
        if ((request.latitude == null) != (request.longitude == null)) throw BadRequestException("latitude and longitude must be provided together")
        val startsAt = when (request.mode!!) {
            PlaydateMode.NOW -> Instant.now()
            PlaydateMode.SCHEDULED -> request.startsAt?.takeIf { it.isAfter(Instant.now()) }
                ?: throw BadRequestException("Scheduled playdates need a future startsAt")
        }
        val invitees = request.inviteePetIds.orEmpty().distinct().filter { it != petId }
        petAccess.requireActivePets(invitees)
        val notifyInvitee = inviteNotifyDecisions(ownerId, invitees)
        val id = UUID.randomUUID()
        jdbc.sql(
            """
            INSERT INTO playdates (id, organizer_owner_id, organizer_pet_id, place_id, location, location_name, mode, starts_at, message, status, created_at)
            VALUES (:id, :owner, :pet, :place,
                    CASE WHEN CAST(:lat AS float8) IS NULL THEN (SELECT location FROM places WHERE id = :place) ELSE $POINT END,
                    COALESCE(:locationName, (SELECT name FROM places WHERE id = :place)), :mode, :starts, :message, 'OPEN', now())
            """,
        ).param("id", id).param("owner", ownerId).param("pet", petId).param("place", request.placeId)
            .param("lat", request.latitude).param("lng", request.longitude).param("locationName", request.locationName?.trim()?.ifEmpty { null })
            .param("mode", request.mode.name).param("starts", Timestamp.from(startsAt)).param("message", request.message?.trim()?.ifEmpty { null })
            .update()
        invitees.forEach { invitee ->
            val inviteeOwner = jdbc.sql("SELECT owner_id FROM pets WHERE id = :pet").param("pet", invitee).query(UUID::class.java).optional().orElse(null)
                ?: return@forEach
            val notify = notifyInvitee[invitee] == true
            jdbc.sql(
                """
                INSERT INTO playdate_invites (id, playdate_id, invitee_pet_id, invitee_owner_id, status, notified, created_at)
                VALUES (:id, :playdate, :pet, :owner, 'PENDING', :notified, now())
                """,
            ).param("id", UUID.randomUUID()).param("playdate", id).param("pet", invitee).param("owner", inviteeOwner).param("notified", notify).update()
            if (notify) {
                notifier.notify(inviteeOwner, NotificationType.PLAYDATE, "Playdate invite",
                    request.message?.take(120) ?: "You were invited to a playdate.", mapOf("playdateId" to id.toString()))
            }
        }
        engagement.recordPlaydate(id, ownerId, petId)
        return playdate(id)
    }

    /**
     * C9: decides which invitee pets generate a notification. Skips the organizer's own pets, owners already notified by
     * this organizer inside [inviteDedupWindow], and repeated owners in the same request. Enforces the daily cap (409).
     * Serialized per organizer so concurrent requests cannot overshoot the cap. `off` keeps the legacy behavior.
     */
    private fun inviteNotifyDecisions(organizerId: UUID, invitees: List<UUID>): Map<UUID, Boolean> {
        if (inviteMode == "off" || invitees.isEmpty()) return invitees.associateWith { true }
        jdbc.sql("SELECT id FROM owners WHERE id = :id FOR UPDATE").param("id", organizerId).query(UUID::class.java).optional()
        val owners = invitees.associateWith { pet ->
            jdbc.sql("SELECT owner_id FROM pets WHERE id = :pet").param("pet", pet).query(UUID::class.java).optional().orElse(null)
        }
        val recent = jdbc.sql(
            """
            SELECT DISTINCT i.invitee_owner_id FROM playdate_invites i JOIN playdates d ON d.id = i.playdate_id
            WHERE d.organizer_owner_id = :organizer AND i.notified AND i.created_at > :since
            """,
        ).param("organizer", organizerId).param("since", Timestamp.from(Instant.now().minus(inviteDedupWindow)))
            .query(UUID::class.java).list().toSet()
        val seen = HashSet<UUID>()
        val decisions = invitees.associateWith { pet ->
            val owner = owners[pet]
            owner != null && owner != organizerId && owner !in recent && seen.add(owner)
        }
        val toNotify = decisions.count { it.value }
        if (toNotify > 0) {
            val today = jdbc.sql(
                """
                SELECT COUNT(*) FROM playdate_invites i JOIN playdates d ON d.id = i.playdate_id
                WHERE d.organizer_owner_id = :organizer AND i.notified AND i.created_at > now() - interval '1 day'
                """,
            ).param("organizer", organizerId).query(Long::class.java).single()
            if (today + toNotify > maxInviteNotificationsPerDay) {
                if (inviteMode == "enforce") throw ConflictException("Daily playdate invite limit reached")
                log.warn("playdate invite cap would be exceeded organizer={} today={} adding={}", organizerId, today, toNotify)
            }
        }
        return if (inviteMode == "enforce") decisions else invitees.associateWith { true }
    }

    @Transactional
    fun respondToInvite(ownerId: UUID, playdateId: UUID, petId: UUID, response: InviteResponse): PlaydateDto {
        val updated = jdbc.sql(
            """
            UPDATE playdate_invites SET status = :status, responded_at = now()
            WHERE playdate_id = :playdate AND invitee_pet_id = :pet AND invitee_owner_id = :owner
              AND status = 'PENDING'
              AND EXISTS (SELECT 1 FROM playdates d WHERE d.id = :playdate AND d.status = 'OPEN')
            """,
        ).param("status", response.name).param("playdate", playdateId).param("pet", petId).param("owner", ownerId).update()
        if (updated == 0) {
            val exists = jdbc.sql("SELECT count(*) FROM playdate_invites WHERE playdate_id = :playdate AND invitee_pet_id = :pet AND invitee_owner_id = :owner")
                .param("playdate", playdateId).param("pet", petId).param("owner", ownerId).query(Long::class.java).single() > 0
            if (!exists) throw NotFoundException("Invite not found")
            throw ConflictException("Invite already answered or playdate no longer open")
        }
        if (response == InviteResponse.ACCEPTED) {
            engagement.recordPlaydate(playdateId, ownerId, petId)
            jdbc.sql("SELECT organizer_owner_id FROM playdates WHERE id = :id").param("id", playdateId).query(UUID::class.java).optional()
                .ifPresent { organizer ->
                    val petName = jdbc.sql("SELECT name FROM pets WHERE id = :pet").param("pet", petId).query(String::class.java).single()
                    notifier.notify(organizer, NotificationType.PLAYDATE, "Playdate accepted", "$petName accepted your playdate invite.",
                        mapOf("playdateId" to playdateId.toString()))
                }
        }
        return playdate(playdateId)
    }

    @Transactional
    fun cancelPlaydate(ownerId: UUID, playdateId: UUID): PlaydateDto {
        val updated = jdbc.sql("UPDATE playdates SET status = 'CANCELLED' WHERE id = :id AND organizer_owner_id = :owner AND status = 'OPEN'")
            .param("id", playdateId).param("owner", ownerId).update()
        if (updated == 0) {
            val exists = jdbc.sql("SELECT count(*) FROM playdates WHERE id = :id AND organizer_owner_id = :owner")
                .param("id", playdateId).param("owner", ownerId).query(Long::class.java).single() > 0
            if (!exists) throw NotFoundException("Playdate not found")
            throw ConflictException("Playdate is no longer open")
        }
        return playdate(playdateId)
    }

    @Transactional(readOnly = true)
    fun myPlaydates(ownerId: UUID): List<PlaydateDto> {
        // Batched hydration: one query for the rows, one for all invites (was 1 + 2N queries).
        val dtos = jdbc.sql(
            """
            SELECT d.*, p.name AS pet_name, ST_Y(d.location::geometry) AS lat, ST_X(d.location::geometry) AS lng
            FROM playdates d JOIN pets p ON p.id = d.organizer_pet_id
            WHERE d.status = 'OPEN' AND d.starts_at > now() - interval '3 hours'
              AND (d.organizer_owner_id = :owner OR EXISTS (SELECT 1 FROM playdate_invites i WHERE i.playdate_id = d.id AND i.invitee_owner_id = :owner))
            ORDER BY d.starts_at LIMIT 50
            """,
        ).param("owner", ownerId).query { rs, _ -> playdateRow(rs, emptyList()) }.list()
        if (dtos.isEmpty()) return dtos
        val invitesByPlaydate = jdbc.sql(
            """
            SELECT i.playdate_id, i.invitee_pet_id, p.name, i.status
            FROM playdate_invites i JOIN pets p ON p.id = i.invitee_pet_id
            WHERE i.playdate_id IN (:ids) ORDER BY i.playdate_id, p.name
            """,
        ).param("ids", dtos.map { it.id }).query { rs, _ ->
            rs.getObject("playdate_id", UUID::class.java) to
                PlaydateInviteDto(rs.getObject("invitee_pet_id", UUID::class.java), rs.getString("name"), rs.getString("status"))
        }.list().groupBy({ it.first }, { it.second })
        return dtos.map { it.copy(invites = invitesByPlaydate[it.id] ?: emptyList()) }
    }

    @Transactional(readOnly = true)
    fun nearbyPets(viewerId: UUID, lat: Double, lng: Double, radius: Int?): List<NearbyPetDto> {
        FeedService.validateCoordinates(lat, lng)
        return jdbc.sql(
            """
            SELECT p.id, p.name, lower(p.species) AS species, p.breed, p.avatar_url, o.display_name, ST_Distance(o.location, $POINT) AS distance,
                   ST_Y(o.location::geometry) AS lat, ST_X(o.location::geometry) AS lng
            FROM pets p JOIN owners o ON o.id = p.owner_id
            WHERE p.status = 'ACTIVE' AND o.status = 'ACTIVE' AND o.id <> :viewer AND o.role = 'OWNER'
              AND o.location IS NOT NULL AND ST_DWithin(o.location, $POINT, :radius)
            ORDER BY distance, p.id LIMIT 50
            """,
        ).param("lat", lat).param("lng", lng).param("viewer", viewerId).param("radius", (radius ?: 2000).coerceIn(100, 10_000))
            .query { rs, _ ->
                NearbyPetDto(rs.getObject("id", UUID::class.java), rs.getString("name"), rs.getString("species"), rs.getString("breed"),
                    rs.getString("avatar_url"), rs.getString("display_name"), (rs.getDouble("distance") / 100).toLong() * 100.0,
                    snap(rs.getDouble("lat")), snap(rs.getDouble("lng")))
            }.list()
    }

    /** Promoted placements for the map surface: active campaigns with MAP_PIN or NEARBY_PROMO whose target
     * location — the partner's advertised business spot — is inside the viewer's area. */
    @Transactional(readOnly = true)
    fun promotedPins(lat: Double, lng: Double, radius: Int?): List<PromotedPinDto> {
        FeedService.validateCoordinates(lat, lng)
        return jdbc.sql(
            """
            SELECT c.id, c.partner_id, c.title, c.description, c.cta, c.cta_type, c.cta_url, c.service_id, c.media_asset_id,
                   COALESCE(pp.business_name, o.display_name) AS partner_name, COALESCE(pp.verified, FALSE) AS verified,
                   ST_Y(c.target_location::geometry) AS pin_lat, ST_X(c.target_location::geometry) AS pin_lng,
                   ST_Distance(c.target_location, $POINT) AS distance
            FROM partner_campaigns c
            JOIN owners o ON o.id = c.partner_id AND o.status = 'ACTIVE'
            LEFT JOIN partner_profiles pp ON pp.partner_id = c.partner_id
            WHERE c.status = 'ACTIVE' AND c.starts_at <= now() AND c.ends_at > now()
              AND c.formats && ARRAY['MAP_PIN', 'NEARBY_PROMO']::varchar[]
              AND c.target_location IS NOT NULL
              AND ST_DWithin(c.target_location, $POINT, :radius)
            ORDER BY distance, c.id LIMIT 20
            """,
        ).param("lat", lat).param("lng", lng).param("radius", (radius ?: 8000).coerceIn(100, MAX_RADIUS_M))
            .query { rs, _ ->
                PromotedPinDto(
                    rs.getObject("id", UUID::class.java), rs.getObject("partner_id", UUID::class.java), rs.getString("partner_name"),
                    rs.getBoolean("verified"), rs.getString("title"), rs.getString("description"), rs.getString("cta"), rs.getString("cta_type"),
                    rs.getString("cta_url"), rs.getObject("service_id", UUID::class.java), rs.getObject("media_asset_id", UUID::class.java)?.let(MediaUrls::of),
                    rs.getDouble("pin_lat"), rs.getDouble("pin_lng"), (rs.getDouble("distance") / 100).toLong() * 100.0,
                )
            }.list()
    }

    /** Snaps a coordinate to the center of a ~500 m grid cell — the only precision ever exposed for pet pins. */
    private fun snap(degrees: Double): Double =
        Math.floor(degrees / LOCATION_GRID_DEGREES) * LOCATION_GRID_DEGREES + LOCATION_GRID_DEGREES / 2

    private fun playdate(id: UUID): PlaydateDto {
        val invites = jdbc.sql(
            "SELECT i.invitee_pet_id, p.name, i.status FROM playdate_invites i JOIN pets p ON p.id = i.invitee_pet_id WHERE i.playdate_id = :id ORDER BY p.name",
        ).param("id", id).query { rs, _ -> PlaydateInviteDto(rs.getObject(1, UUID::class.java), rs.getString(2), rs.getString(3)) }.list()
        return jdbc.sql(
            """
            SELECT d.*, p.name AS pet_name, ST_Y(d.location::geometry) AS lat, ST_X(d.location::geometry) AS lng
            FROM playdates d JOIN pets p ON p.id = d.organizer_pet_id WHERE d.id = :id
            """,
        ).param("id", id).query { rs, _ -> playdateRow(rs, invites) }.single()
    }

    /** Maps a playdates row (already joined with the organizer pet) sharing the shape between single and batched loads. */
    private fun playdateRow(rs: java.sql.ResultSet, invites: List<PlaydateInviteDto>): PlaydateDto =
        PlaydateDto(
            rs.getObject("id", UUID::class.java), rs.getObject("organizer_owner_id", UUID::class.java), rs.getObject("organizer_pet_id", UUID::class.java),
            rs.getString("pet_name"), PlaydateMode.valueOf(rs.getString("mode")), rs.getTimestamp("starts_at").toInstant(),
            rs.getObject("place_id", UUID::class.java), rs.getString("location_name"), rs.getObject("lat") as Double?,
            rs.getObject("lng") as Double?, rs.getString("message"), rs.getString("status"), invites,
        )

    private fun alertSelect() = """
        SELECT a.id, a.pet_id, p.name AS pet_name, lower(p.species) AS pet_species, a.owner_id, a.description, a.contact_phone,
               a.photo_media_id, ST_Y(a.last_seen_location::geometry) AS lat, ST_X(a.last_seen_location::geometry) AS lng,
               a.last_seen_at, a.radius_m, a.status,
               CASE WHEN CAST(:lat AS float8) IS NULL THEN NULL ELSE ST_Distance(a.last_seen_location, $POINT) END AS distance,
               (SELECT COUNT(*) FROM lost_pet_sightings s WHERE s.alert_id = a.id) AS sightings
        FROM lost_pet_alerts a JOIN pets p ON p.id = a.pet_id
    """

    private fun alert(id: UUID, lat: Double?, lng: Double?): LostPetAlertDto =
        jdbc.sql("${alertSelect()} WHERE a.id = :id").param("id", id).param("lat", lat).param("lng", lng)
            .query { rs, _ -> alertRow(rs) }.single()

    private fun alertRow(rs: ResultSet) = LostPetAlertDto(
        rs.getObject("id", UUID::class.java), rs.getObject("pet_id", UUID::class.java), rs.getString("pet_name"), rs.getString("pet_species"),
        rs.getObject("owner_id", UUID::class.java), rs.getString("description"), rs.getString("contact_phone"),
        rs.getObject("photo_media_id", UUID::class.java)?.let(MediaUrls::of), rs.getDouble("lat"), rs.getDouble("lng"),
        rs.getTimestamp("last_seen_at").toInstant(), rs.getInt("radius_m"), rs.getString("status"),
        (rs.getObject("distance") as Number?)?.toDouble(), rs.getLong("sightings"),
    )

    private fun place(rs: ResultSet) = PlaceDto(
        rs.getObject("id", UUID::class.java), rs.getString("name"), PlaceCategory.valueOf(rs.getString("category")),
        rs.getDouble("lat"), rs.getDouble("lng"), (rs.getObject("distance") as Number?)?.toDouble(), rs.getString("address"),
        rs.getString("description"), (rs.getObject("rating") as Number?)?.toDouble(), rs.getInt("rating_count"),
        rs.getObject("partner_id", UUID::class.java), rs.getBoolean("verified"), rs.getLong("check_ins_today"),
    )
}
