package com.pawmotionai.feed

import com.pawmotionai.support.ApiIntegrationTest
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class FeedApiIT : ApiIntegrationTest() {

    private fun shareActivity(session: Session, petId: UUID, minutesAgo: Long) = expect(201, call("POST", "/api/activities", session.token, mapOf(
        "petId" to petId, "type" to "walk", "startedAt" to Instant.now().minusSeconds(minutesAgo * 60).toString(),
        "durationSeconds" to 900, "distanceMeters" to 1500, "latitude" to -23.56, "longitude" to -46.65, "shareToPawCity" to true,
    )))["id"].asString()

    private fun activeCampaign(partner: Session, title: String, species: String = "{}") {
        jdbc.update("UPDATE owners SET avatar_url = ? WHERE id = ?", "/media/partner-${partner.ownerId}.png", partner.ownerId)
        jdbc.update(
            """
            INSERT INTO partner_campaigns (id, partner_id, title, description, target_audience, cta, status, created_at, updated_at,
                credits_charged, expires_at, starts_at, ends_at, target_species, formats)
            VALUES (?, ?, ?, 'Spa day for your pet', 'dogs', 'Book now', 'ACTIVE', now(), now(), 500,
                now() + interval '30 day', now() - interval '1 day', now() + interval '30 day', CAST(? AS varchar(32)[]), '{FEED_CARD}')
            """.trimIndent(),
            UUID.randomUUID(), partner.ownerId, title, species,
        )
    }

    @Test
    fun `reply notifies the parent comment author without duplicating the post author`() {
        val ana = registerOwner("Ana")
        val bia = registerOwner("Bia")
        val carol = registerOwner("Carol")
        val petId = createPet(ana)
        val activityId = shareActivity(ana, petId, 5)
        // Lookup by ref_id: other tests seed activities whose startedAt-derived published_at could outrank ours.
        val itemId = jdbc.queryForObject("SELECT id FROM feed_items WHERE ref_id = ?::uuid", UUID::class.java, activityId)!!

        fun titles(session: Session): List<String> =
            expect(200, call("GET", "/api/notifications?size=20", session.token))["items"].elements().map { it["title"].asString() }

        // Bia comments on Ana's post: Ana (post author) gets "New comment".
        val root = expect(201, call("POST", "/api/feed/$itemId/comments", bia.token, mapOf("body" to "Lovely walk!")))
        assertTrue(titles(ana).count { it == "New comment" } == 1, "post author should get New comment")
        assertTrue(titles(bia).none { it == "New comment" }, "commenter must not be notified about their own comment")

        // Carol replies to Bia: Bia gets "New reply", Ana gets another "New comment" (she is not the parent author).
        expect(201, call("POST", "/api/feed/$itemId/comments", carol.token, mapOf(
            "body" to "Cute indeed", "parentCommentId" to root["id"].asString())))
        assertTrue(titles(bia).any { it == "New reply" }, "parent comment author should get New reply")
        assertEquals(2, titles(ana).count { it == "New comment" })

        // Bia replies to her own comment: no self notification.
        expect(201, call("POST", "/api/feed/$itemId/comments", bia.token, mapOf(
            "body" to "Self reply", "parentCommentId" to root["id"].asString())))
        assertEquals(1, titles(bia).count { it == "New reply" }, "self replies must not notify")

        // Carol replies to Ana's own comment: Ana is both post and parent author — exactly one notification.
        val anaComment = expect(201, call("POST", "/api/feed/$itemId/comments", ana.token, mapOf("body" to "Thanks!")))
        val before = titles(ana).count { it == "New comment" } + titles(ana).count { it == "New reply" }
        expect(201, call("POST", "/api/feed/$itemId/comments", carol.token, mapOf(
            "body" to "Welcome", "parentCommentId" to anaComment["id"].asString())))
        val after = titles(ana).count { it == "New comment" } + titles(ana).count { it == "New reply" }
        assertEquals(before + 1, after, "post author who is also the parent author must be notified exactly once")
    }

    @Test
    fun `feed pages interleave sponsored cards and typed reactions round-trip`() {
        val ana = registerOwner("Ana")
        // The feed is global for viewers without location, and the suite shares one database: scope both owners to a
        // unique neighborhood so items from other test classes cannot outrank the ones seeded here.
        val neighborhood = "feed-it-${UUID.randomUUID()}"
        val petId = createPet(ana)
        repeat(12) { shareActivity(ana, petId, it.toLong() + 1) }
        val partner = registerOwner("Spa", role = "PARTNER")
        activeCampaign(partner, "Spa A")
        activeCampaign(partner, "Spa B")
        activeCampaign(partner, "Cats only", species = "{CAT}")

        val viewer = registerOwner("Bia")
        jdbc.update("UPDATE owners SET neighborhood = ? WHERE id IN (?, ?)", neighborhood, ana.ownerId, viewer.ownerId)
        val page = expect(200, call("GET", "/api/feed?size=10", viewer.token))
        val types = page["items"].elements().map { it["type"].asString() }

        assertTrue(types.count { it != "SPONSORED" } >= 8, "expected organic cards, got $types")
        assertTrue(types.any { it == "ACTIVITY" })
        assertTrue(types.any { it == "ACHIEVEMENT" })
        assertTrue(types.count { it == "SPONSORED" } >= 1)
        assertTrue(types.first() != "SPONSORED")
        types.zipWithNext().forEach { (a, b) -> assertTrue(a != "SPONSORED" || b != "SPONSORED") }
        val sponsored = page["items"].elements().filter { it["type"].asString() == "SPONSORED" }
        assertTrue(sponsored.all { it["sponsored"]["label"].asString() == "Sponsored" })
        assertTrue(sponsored.all { it["sponsored"]["partnerAvatarUrl"].asString().isNotBlank() })
        assertTrue(sponsored.none { it["sponsored"]["title"].asString() == "Cats only" })
        assertEquals(sponsored.size, sponsored.map { it["sponsored"]["campaignId"].asString() }.distinct().size)
        assertTrue(page["hasNext"].asBoolean())

        val itemId = page["items"][0]["id"].asString()
        val reacted = expect(200, call("PUT", "/api/feed/$itemId/reaction", viewer.token, mapOf("type" to "LAUGH")))
        assertEquals("LAUGH", reacted["viewerReaction"].asString())
        assertEquals(1, reacted["counts"]["LAUGH"].asInt())
        val cleared = expect(200, call("DELETE", "/api/feed/$itemId/reaction", viewer.token))
        assertEquals(0, cleared["counts"]["LAUGH"].asInt())

        val root = expect(201, call("POST", "/api/feed/$itemId/comments", viewer.token, mapOf("body" to "  So cute!  ")))
        val rootId = root["id"].asString()
        expect(201, call("POST", "/api/feed/$itemId/comments", viewer.token, mapOf("body" to "A newer top-level comment")))
        val reply = expect(201, call("POST", "/api/feed/$itemId/comments", viewer.token, mapOf(
            "body" to "Replying in the thread", "parentCommentId" to rootId,
        )))
        assertEquals(rootId, reply["parentCommentId"].asString())
        val nestedReply = expect(201, call("POST", "/api/feed/$itemId/comments", viewer.token, mapOf(
            "body" to "Replying to a reply", "parentCommentId" to reply["id"].asString(),
        )))
        assertEquals(rootId, nestedReply["parentCommentId"].asString())
        expect(404, call("POST", "/api/feed/$itemId/comments", viewer.token, mapOf(
            "body" to "No parent", "parentCommentId" to UUID.randomUUID().toString(),
        )))
        val otherItemId = page["items"].elements().first { it["type"].asString() != "SPONSORED" && it["id"].asString() != itemId }["id"].asString()
        val foreign = expect(201, call("POST", "/api/feed/$otherItemId/comments", viewer.token, mapOf("body" to "On another item")))
        expect(400, call("POST", "/api/feed/$itemId/comments", viewer.token, mapOf(
            "body" to "Wrong item", "parentCommentId" to foreign["id"].asString(),
        )))
        val comments = expect(200, call("GET", "/api/feed/$itemId/comments", viewer.token))
        assertEquals(listOf("So cute!", "Replying in the thread", "Replying to a reply", "A newer top-level comment"), comments["items"].elements().map { it["body"].asString() })
        assertEquals(rootId, comments["items"][1]["parentCommentId"].asString())
        assertEquals(rootId, comments["items"][2]["parentCommentId"].asString())

        val campaignId = sponsored[0]["sponsored"]["campaignId"].asString()
        repeat(2) { expect(204, call("POST", "/api/ads/$campaignId/events", viewer.token, mapOf("type" to "IMPRESSION", "placement" to "FEED_CARD"))) }
        expect(204, call("POST", "/api/ads/$campaignId/events", viewer.token, mapOf("type" to "CLICK", "placement" to "FEED_CARD")))
        assertEquals(2L, jdbc.queryForObject("SELECT COUNT(*) FROM campaign_events WHERE campaign_id = ?::uuid", Long::class.java, campaignId))
    }

    @Test
    fun `feed rejects invalid input`() {
        val viewer = registerOwner("Caio")
        expect(400, call("GET", "/api/feed?lat=10", viewer.token))
        expect(404, call("PUT", "/api/feed/${UUID.randomUUID()}/reaction", viewer.token, mapOf("type" to "PAW")))
        expect(422, call("PUT", "/api/feed/${UUID.randomUUID()}/reaction", viewer.token, mapOf<String, Any>()))
        expect(401, call("GET", "/api/feed"))
    }

    @Test
    fun `small feeds still carry one sponsored card after the organic items`() {
        val ana = registerOwner("Ana")
        val petId = createPet(ana)
        // Only two organic cards — below the old five-card threshold that made approved campaigns invisible.
        repeat(2) { shareActivity(ana, petId, it.toLong() + 1) }
        val partner = registerOwner("Spa", role = "PARTNER")
        activeCampaign(partner, "Small feed spa")

        val viewer = registerOwner("Bia")
        // Scope the shared-database feed to a unique neighborhood pair so other suites cannot interfere.
        val neighborhood = "small-feed-${UUID.randomUUID()}"
        jdbc.update("UPDATE owners SET neighborhood = ? WHERE id IN (?, ?)", neighborhood, ana.ownerId, viewer.ownerId)

        val page = expect(200, call("GET", "/api/feed?size=10", viewer.token))
        val types = page["items"].elements().map { it["type"].asString() }
        assertTrue(types.count { it != "SPONSORED" } in 2..4, "expected few organic cards (activities plus generated achievements), got $types")
        assertEquals(1, types.count { it == "SPONSORED" }, "a sponsored card must close even a small feed, got $types")
        assertEquals("SPONSORED", types.last(), "the sponsored card trails the organic items")
    }
}
