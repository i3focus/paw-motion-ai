package com.pawmotionai.community

import com.pawmotionai.support.ApiIntegrationTest
import java.util.UUID
import org.junit.jupiter.api.Test
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class CommunityApiIT : ApiIntegrationTest() {

    @Test
    fun `community lifecycle join events rsvp and discover`() {
        val ana = registerOwner("Ana")
        val bia = registerOwner("Bia")

        val community = expect(201, call("POST", "/api/communities", ana.token, mapOf(
            "name" to "Golden Club", "kind" to "BREED", "description" to "Golden retrievers",
        )))
        val id = community["id"].asString()
        assertEquals(true, community["joined"].asBoolean())
        assertEquals("MODERATOR", community["role"].asString())

        // The suite shares one database across test classes, so other BREED communities may exist:
        // pin the created community by id instead of assuming global counts.
        val listed = expect(200, call("GET", "/api/communities?kind=BREED", bia.token))
        val mine = listed["items"].firstOrNull { it["id"].asString() == id }
            ?: throw AssertionError("created community missing from BREED listing: ${listed["items"]}")
        assertEquals(1, mine["memberCount"].asInt())

        val joined = expect(200, call("POST", "/api/communities/$id/join", bia.token))
        assertEquals(2, joined["memberCount"].asInt())

        val event = expect(201, call("POST", "/api/communities/$id/events", bia.token, mapOf(
            "title" to "Park meetup", "startsAt" to Instant.now().plusSeconds(7200).toString(), "locationName" to "City Park",
        )))
        expect(403, call("POST", "/api/communities/$id/events", registerOwner("Caio").token, mapOf(
            "title" to "Sneaky", "startsAt" to Instant.now().plusSeconds(7200).toString(),
        )))

        val rsvp = expect(200, call("POST", "/api/events/${event["id"].asString()}/rsvp", ana.token, mapOf("status" to "GOING")))
        assertEquals(1, rsvp["goingCount"].asInt())
        assertEquals("GOING", rsvp["viewerRsvp"].asString())

        val discover = expect(200, call("GET", "/api/discover", ana.token))
        assertTrue(discover["communities"].any { it["id"].asString() == id })
        assertTrue(discover.has("events") && discover.has("sponsored"))

        val left = expect(200, call("DELETE", "/api/communities/$id/join", bia.token))
        assertEquals(1, left["memberCount"].asInt())
    }

    @Test
    fun `community create validates input`() {
        val ana = registerOwner("Ana")
        expect(422, call("POST", "/api/communities", ana.token, mapOf("name" to "", "kind" to "BREED")))
        expect(400, call("POST", "/api/communities", ana.token, mapOf("name" to "X", "kind" to "BREED", "coverUrl" to "javascript:alert(1)")))
        expect(400, call("PATCH", "/api/me", ana.token, mapOf("avatarUrl" to "data:text/html,x")))
        val mediaPath = "/api/media/${java.util.UUID.randomUUID()}"
        val avatarUpdated = expect(200, call("PATCH", "/api/me", ana.token, mapOf("avatarUrl" to mediaPath)))
        assertEquals(mediaPath, avatarUpdated["avatarUrl"].asString())
        val partner = registerOwner("Spa", role = "PARTNER")
        expect(400, call("PATCH", "/api/partner/profile", partner.token, mapOf("website" to "ftp://x.com")))
        expect(400, call("PATCH", "/api/partner/profile", partner.token, mapOf("coverUrl" to "https://")))
        expect(200, call("PATCH", "/api/partner/profile", partner.token, mapOf("website" to "https://x.com", "coverUrl" to "https://x.com/c.png")))
        expect(401, call("GET", "/api/communities"))
    }

    @Test
    fun `discover serves non-geo sponsored campaigns even without viewer coordinates`() {
        val viewer = registerOwner("Vic")
        val partner = registerOwner("Spa", role = "PARTNER")
        jdbc.update(
            """
            INSERT INTO partner_campaigns (id, partner_id, title, description, target_audience, cta, status, created_at, updated_at,
                credits_charged, expires_at, starts_at, ends_at, target_species, formats)
            VALUES (?, ?, ?, 'desc', 'dogs', 'Book now', 'ACTIVE', now(), now(), 500,
                now() + interval '30 day', now() - interval '1 day', now() + interval '30 day', '{}', '{DISCOVER_HIGHLIGHT}')
            """.trimIndent(),
            UUID.randomUUID(), partner.ownerId, "Discover spa",
        )

        // No lat/lng at all — the campaign has no geo-targeting, so it must still be served.
        val discover = expect(200, call("GET", "/api/discover", viewer.token))
        assertTrue(discover["sponsored"].any { it["title"].asString() == "Discover spa" },
            "non-geo campaigns must reach discover even when the viewer position is unknown")
    }
}
