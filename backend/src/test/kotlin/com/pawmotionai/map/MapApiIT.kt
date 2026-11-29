package com.pawmotionai.map

import com.pawmotionai.support.ApiIntegrationTest
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class MapApiIT : ApiIntegrationTest() {

    private fun place(name: String, category: String, lat: Double, lng: Double): UUID {
        val id = UUID.randomUUID()
        jdbc.update(
            "INSERT INTO places (id, name, category, location, created_at, updated_at) VALUES (?, ?, ?, ST_SetSRID(ST_MakePoint(?, ?), 4326)::geography, now(), now())",
            id, name, category, lng, lat,
        )
        return id
    }

    @Test
    fun `places are filtered by radius and category and sorted by distance`() {
        val ana = registerOwner("Ana")
        val pet = createPet(ana)
        val park = place("Ibirapuera Park", "PARK", -23.5874, -46.6576)
        place("Villa-Lobos Park", "PARK", -23.5466, -46.7230)
        place("Vet Center", "VET", -23.5880, -46.6580)
        place("Far Park", "PARK", -22.9068, -43.1729)

        val parks = expect(200, call("GET", "/api/places?lat=-23.5870&lng=-46.6570&radius=10000&category=PARK", ana.token))
        assertEquals(listOf("Ibirapuera Park", "Villa-Lobos Park"), parks["items"].elements().map { it["name"].asString() })
        val all = expect(200, call("GET", "/api/places?lat=-23.5870&lng=-46.6570&radius=2000", ana.token))
        assertEquals(2, all["items"].size())
        val search = expect(200, call("GET", "/api/places?lat=-23.5870&lng=-46.6570&radius=50000&q=vet", ana.token))
        assertEquals("Vet Center", search["items"][0]["name"].asString())
        expect(400, call("GET", "/api/places?lat=-123&lng=0", ana.token))

        expect(201, call("POST", "/api/places/$park/check-ins", ana.token, mapOf("petId" to pet)))
        expect(409, call("POST", "/api/places/$park/check-ins", ana.token, mapOf("petId" to pet)))
        assertEquals(1, expect(200, call("GET", "/api/places/$park", ana.token))["checkInsToday"].asInt())
        val bia = registerOwner("Bia")
        expect(403, call("POST", "/api/places/$park/check-ins", bia.token, mapOf("petId" to pet)))
    }

    @Test
    fun `lost pet alert lifecycle`() {
        val ana = registerOwner("Ana")
        val pet = createPet(ana, "Thor")
        val bia = registerOwner("Bia")
        val body = mapOf(
            "petId" to pet, "description" to "Golden, red collar", "latitude" to -23.56, "longitude" to -46.65,
            "lastSeenAt" to Instant.now().minusSeconds(600).toString(), "radiusMeters" to 2000,
        )
        expect(403, call("POST", "/api/lost-pets", bia.token, body))
        val alert = expect(201, call("POST", "/api/lost-pets", ana.token, body))
        expect(409, call("POST", "/api/lost-pets", ana.token, body))

        val nearby = expect(200, call("GET", "/api/lost-pets?lat=-23.561&lng=-46.651", bia.token))
        assertEquals("Thor", nearby[0]["petName"].asString())
        assertEquals(0, expect(200, call("GET", "/api/lost-pets?lat=-22.90&lng=-43.17", bia.token)).size())

        val alertId = alert["id"].asString()
        expect(204, call("POST", "/api/lost-pets/$alertId/sightings", bia.token, mapOf("latitude" to -23.562, "longitude" to -46.652, "seenAt" to Instant.now().toString())))
        expect(403, call("POST", "/api/lost-pets/$alertId/resolve", bia.token, mapOf("found" to true)))
        val resolved = expect(200, call("POST", "/api/lost-pets/$alertId/resolve", ana.token, mapOf("found" to true)))
        assertEquals("FOUND", resolved["status"].asString())
        assertEquals(1, resolved["sightings"].asInt())
    }

    @Test
    fun `playdate invites can be answered only by the invited owner`() {
        val ana = registerOwner("Ana")
        val thor = createPet(ana, "Thor")
        val bia = registerOwner("Bia")
        val luna = createPet(bia, "Luna")
        val park = place("City Park", "PARK", -15.7939, -47.8828)

        expect(400, call("POST", "/api/playdates", ana.token, mapOf("petId" to thor, "mode" to "SCHEDULED", "placeId" to park)))
        val playdate = expect(201, call("POST", "/api/playdates", ana.token, mapOf(
            "petId" to thor, "mode" to "SCHEDULED", "placeId" to park, "startsAt" to Instant.now().plusSeconds(3600).toString(),
            "inviteePetIds" to listOf(luna),
        )))
        assertEquals("City Park", playdate["locationName"].asString())
        val id = playdate["id"].asString()
        expect(404, call("POST", "/api/playdates/$id/respond", ana.token, mapOf("petId" to luna, "response" to "ACCEPTED")))
        val answered = expect(200, call("POST", "/api/playdates/$id/respond", bia.token, mapOf("petId" to luna, "response" to "ACCEPTED")))
        assertEquals("ACCEPTED", answered["invites"][0]["status"].asString())
        assertTrue(expect(200, call("GET", "/api/playdates", bia.token)).size() == 1)
    }

    @Test
    fun `owner location update validates coordinates and can be cleared`() {
        val ana = registerOwner("Ana")

        expect(200, call("PATCH", "/api/me/location", ana.token, mapOf("latitude" to -23.5614, "longitude" to -46.6559)))
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM owners WHERE id = ? AND location IS NOT NULL", Int::class.java, ana.ownerId))

        expect(400, call("PATCH", "/api/me/location", ana.token, mapOf("latitude" to -91.0, "longitude" to 0.0)))
        expect(400, call("PATCH", "/api/me/location", ana.token, mapOf("latitude" to 0.0, "longitude" to 181.0)))
        expect(400, call("PATCH", "/api/me/location", ana.token, mapOf("latitude" to -23.5)))
        expect(400, call("PATCH", "/api/me/location", ana.token, mapOf("longitude" to -46.6)))

        expect(200, call("PATCH", "/api/me/location", ana.token, mapOf("latitude" to null, "longitude" to null)))
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM owners WHERE id = ? AND location IS NULL", Int::class.java, ana.ownerId))
    }

    @Test
    fun `nearby pets surface only after owner shares location and expose snapped approximate coordinates`() {
        val ana = registerOwner("Ana")
        val bia = registerOwner("Bia")
        createPet(bia, "Thor")

        // Without any shared location the pet is invisible to nearby discovery.
        val empty = expect(200, call("GET", "/api/pets/nearby?lat=-23.561&lng=-46.651&radius=5000", ana.token))
        assertEquals(0, empty.size())

        // Bia shares her position; Ana queries from a point ~600 m away — inside the radius.
        expect(200, call("PATCH", "/api/me/location", bia.token, mapOf("latitude" to -23.5614, "longitude" to -46.6559)))
        val nearby = expect(200, call("GET", "/api/pets/nearby?lat=-23.566&lng=-46.653&radius=5000", ana.token))
        assertEquals(1, nearby.size())
        assertEquals("Thor", nearby[0]["petName"].asString())
        assertTrue(nearby[0]["distanceMeters"].asDouble() % 100.0 == 0.0, "distances must stay rounded to 100 m")

        // Privacy: the pin is never the exact household — it must sit at the center of a ~500 m grid cell.
        val lat = nearby[0]["latitude"].asDouble()
        val lng = nearby[0]["longitude"].asDouble()
        assertTrue(Math.abs(lat - -23.5614) > 0.0004 || Math.abs(lng - -46.6559) > 0.0004,
            "returned pin must not equal the exact stored position")
        val cellLat = (lat / 0.005).let { it - Math.floor(it) }
        assertTrue(Math.abs(cellLat - 0.5) < 0.001, "latitude must be snapped to the grid center")
        assertTrue(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)

        // The viewer never sees their own pets, and partners are excluded from nearby pets.
        val self = expect(200, call("GET", "/api/pets/nearby?lat=-23.561&lng=-46.655&radius=5000", bia.token))
        assertEquals(0, self.size())

        // Clearing the location hides the pet again.
        expect(200, call("PATCH", "/api/me/location", bia.token, mapOf("latitude" to null, "longitude" to null)))
        assertEquals(0, expect(200, call("GET", "/api/pets/nearby?lat=-23.561&lng=-46.655&radius=5000", ana.token)).size())
    }

    @Test
    fun `promoted pins surface active map campaigns at their target location only`() {
        val ana = registerOwner("Ana")
        val partner = registerOwner("Spa", role = "PARTNER")
        fun campaign(title: String, formats: String, lng: Double, lat: Double, withLocation: Boolean = true) {
            jdbc.update(
                """
                INSERT INTO partner_campaigns (id, partner_id, title, description, target_audience, cta, status, created_at, updated_at,
                    credits_charged, expires_at, starts_at, ends_at, target_species, formats, target_location)
                VALUES (?, ?, ?, 'desc', 'dogs', 'Book now', 'ACTIVE', now(), now(), 500,
                    now() + interval '30 day', now() - interval '1 day', now() + interval '30 day', '{}', CAST(? AS varchar(24)[]),
                    CASE WHEN ? THEN ST_SetSRID(ST_MakePoint(?, ?), 4326)::geography ELSE NULL END)
                """.trimIndent(),
                UUID.randomUUID(), partner.ownerId, title, formats, withLocation, lng, lat,
            )
        }
        campaign("Pin spa", "{MAP_PIN}", -46.6559, -23.5614)
        campaign("Pin and nearby", "{MAP_PIN,NEARBY_PROMO}", -46.6560, -23.5615)
        campaign("Feed only", "{FEED_CARD}", -46.6559, -23.5614)
        campaign("Pin without location", "{MAP_PIN}", -46.6559, -23.5614, withLocation = false)
        campaign("Far pin", "{MAP_PIN}", -43.1729, -22.9068)

        val pins = expect(200, call("GET", "/api/map/promoted-pins?lat=-23.561&lng=-46.655&radius=5000", ana.token))
        val titles = pins.elements().map { it["title"].asString() }
        assertEquals(listOf("Pin and nearby", "Pin spa"), titles.sorted())
        val pin = pins.elements().first { it["title"].asString() == "Pin spa" }
        assertEquals("Sponsored", pin["label"].asString())
        // Business spot is exact — unlike pet pins, nothing is snapped.
        assertTrue(Math.abs(pin["latitude"].asDouble() - -23.5614) < 0.0001)
        assertTrue(pin["distanceMeters"].asDouble() % 100.0 == 0.0)
    }
}
