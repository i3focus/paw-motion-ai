package com.pawmotionai.feed

import com.pawmotionai.feed.domain.AdCandidate
import com.pawmotionai.feed.domain.FeedRanking
import com.pawmotionai.feed.domain.FeedSlot
import com.pawmotionai.feed.domain.RankCandidate
import com.pawmotionai.feed.domain.ViewerProfile
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant
import java.util.UUID
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class FeedRankingTest {

    private val now = Instant.parse("2026-11-11T12:00:00Z")

    private fun candidate(hoursAgo: Long) =
        RankCandidate(UUID.randomUUID(), now.minus(Duration.ofHours(hoursAgo)))

    @Test
    fun `newer items rank above older items`() {
        val old = candidate(48)
        val fresh = candidate(1)
        assertEquals(listOf(fresh, old), FeedRanking.rank(listOf(old, fresh)))
    }

    @Test
    fun `ranking is chronological regardless of input order`() {
        // D-019: the timeline is strictly newest-first — no engagement or follow signal can reorder it.
        val newest = candidate(1)
        val middle = candidate(2)
        val oldest = candidate(72)
        assertEquals(listOf(newest, middle, oldest), FeedRanking.rank(listOf(oldest, newest, middle)))
    }

    @Test
    fun `equal timestamps fall back to a stable id ordering`() {
        val a = candidate(2)
        val b = candidate(2)
        val first = FeedRanking.rank(listOf(a, b)).map { it.id }
        assertEquals(first, FeedRanking.rank(listOf(b, a)).map { it.id })
    }

    @Test
    fun `sponsored items are never first, never consecutive and never repeat a campaign`() {
        val organic = (1..17).toList()
        val campaign = UUID.randomUUID()
        val ads = listOf(campaign, campaign, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID())

        val slots = FeedRanking.interleave(organic, ads, { it })

        assertTrue(slots.first() is FeedSlot.Organic)
        slots.zipWithNext().forEach { (a, b) -> assertTrue(a is FeedSlot.Organic || b is FeedSlot.Organic) }
        val sponsored = slots.filterIsInstance<FeedSlot.Sponsored<UUID>>().map { it.ad }
        assertEquals(3, sponsored.size)
        assertEquals(sponsored.distinct(), sponsored)
        assertEquals(5, slots.indexOfFirst { it is FeedSlot.Sponsored })
        assertTrue(organic.size / sponsored.size >= FeedRanking.SPONSORED_EVERY)
    }

    @Test
    fun `short pages carry one trailing sponsored card`() {
        // Below the five-card threshold there is no natural slot, so exactly one sponsored card closes the page —
        // otherwise approved campaigns would never surface in small feeds.
        val slots = FeedRanking.interleave(listOf(1, 2, 3, 4), listOf(UUID.randomUUID()), { it })
        assertEquals(5, slots.size)
        assertTrue(slots.dropLast(1).all { it is FeedSlot.Organic })
        assertTrue(slots.last() is FeedSlot.Sponsored)
    }

    @Test
    fun `empty pages carry no sponsored items`() {
        assertTrue(FeedRanking.interleave(emptyList<Int>(), listOf(UUID.randomUUID()), { it }).isEmpty())
    }

    @Test
    fun `ad targeting filters species, breed and radius`() {
        val viewer = ViewerProfile(setOf("DOG"), setOf("Golden Retriever"), setOf("swimming"))
        fun ad(species: Set<String> = emptySet(), breeds: Set<String> = emptySet(), distance: Double? = null, radius: Int? = null) =
            AdCandidate(UUID.randomUUID(), distance, radius, species, breeds, setOf("swimming"))

        assertNull(FeedRanking.relevance(ad(species = setOf("CAT")), viewer))
        assertNull(FeedRanking.relevance(ad(breeds = setOf("poodle")), viewer))
        assertNull(FeedRanking.relevance(ad(distance = 12_000.0, radius = 10_000), viewer))
        val near = assertNotNull(FeedRanking.relevance(ad(species = setOf("dog"), distance = 1_000.0, radius = 10_000), viewer))
        val far = assertNotNull(FeedRanking.relevance(ad(species = setOf("dog"), distance = 9_000.0, radius = 10_000), viewer))
        assertTrue(near > far)
    }
}

class FeedRankingRejectionReasonTest {

    private val viewer = ViewerProfile(species = setOf("CAT"), breeds = emptySet(), interests = emptySet())

    @Test
    fun `reports species mismatch with both sides of the comparison`() {
        val ad = AdCandidate(UUID.randomUUID(), null, null, setOf("DOG"), emptySet(), emptySet())
        val reason = FeedRanking.rejectionReason(ad, viewer)!!
        assertTrue("DOG" in reason && "CAT" in reason, reason)
    }

    @Test
    fun `reports distance outside the radius`() {
        val ad = AdCandidate(UUID.randomUUID(), 8200.0, 5000, emptySet(), emptySet(), emptySet())
        val reason = FeedRanking.rejectionReason(ad, viewer)!!
        assertTrue("8200" in reason && "5000" in reason, reason)
    }

    @Test
    fun `null when the ad is eligible`() {
        val ad = AdCandidate(UUID.randomUUID(), 1000.0, 5000, setOf("CAT"), emptySet(), emptySet())
        assertNull(FeedRanking.rejectionReason(ad, viewer))
    }
}
