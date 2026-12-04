package com.pawmotionai.feed.domain

import java.time.Duration
import java.time.Instant
import java.util.UUID

data class RankCandidate(
    val id: UUID,
    val publishedAt: Instant,
)

data class ViewerProfile(
    val species: Set<String>,
    val breeds: Set<String>,
    val interests: Set<String>,
)

data class AdCandidate(
    val campaignId: UUID,
    val distanceMeters: Double?,
    val radiusMeters: Int?,
    val targetSpecies: Set<String>,
    val targetBreeds: Set<String>,
    val targetInterests: Set<String>,
)

sealed interface FeedSlot<out T, out A> {
    data class Organic<T>(val item: T) : FeedSlot<T, Nothing>
    data class Sponsored<A>(val ad: A) : FeedSlot<Nothing, A>
}

object FeedRanking {
    const val SPONSORED_EVERY = 5
    val CANDIDATE_WINDOW: Duration = Duration.ofDays(14)

    /** Strictly chronological: newest first, id as a stable tiebreak for equal timestamps. Timeline ordering
     * is a product requirement (D-019) — engagement signals are meaningless at this network size. */
    fun rank(candidates: List<RankCandidate>): List<RankCandidate> =
        candidates.sortedWith(compareByDescending<RankCandidate> { it.publishedAt }.thenBy { it.id })

    /** Returns a relevance score, or null when the viewer is outside the campaign's targeting. */
    fun relevance(ad: AdCandidate, viewer: ViewerProfile): Double? {
        val species = viewer.species.map { it.uppercase() }.toSet()
        val breeds = viewer.breeds.map { it.lowercase() }.toSet()
        val interests = viewer.interests.map { it.lowercase() }.toSet()
        if (ad.targetSpecies.isNotEmpty() && ad.targetSpecies.none { it.uppercase() in species }) return null
        if (ad.targetBreeds.isNotEmpty() && ad.targetBreeds.none { it.lowercase() in breeds }) return null
        if (ad.distanceMeters != null && ad.radiusMeters != null && ad.distanceMeters > ad.radiusMeters) return null
        val interestMatches = ad.targetInterests.count { it.lowercase() in interests }
        val proximity = if (ad.distanceMeters == null || ad.radiusMeters == null) 0.0 else 1.0 - ad.distanceMeters / ad.radiusMeters
        val targetingBonus = (if (ad.targetSpecies.isNotEmpty()) 0.5 else 0.0) + (if (ad.targetBreeds.isNotEmpty()) 1.0 else 0.0)
        return 1.0 + interestMatches + proximity + targetingBonus
    }

    /** Explains, in operator-readable terms, why [relevance] rejected this ad for the viewer —
     * null when the ad is eligible. Mirrors the hard filters exactly; used for delivery diagnostics. */
    fun rejectionReason(ad: AdCandidate, viewer: ViewerProfile): String? {
        val species = viewer.species.map { it.uppercase() }.toSet()
        val breeds = viewer.breeds.map { it.lowercase() }.toSet()
        if (ad.targetSpecies.isNotEmpty() && ad.targetSpecies.none { it.uppercase() in species }) {
            return "species targeting ${ad.targetSpecies} matches none of the viewer pet species $species"
        }
        if (ad.targetBreeds.isNotEmpty() && ad.targetBreeds.none { it.lowercase() in breeds }) {
            return "breed targeting ${ad.targetBreeds} matches none of the viewer pet breeds"
        }
        if (ad.distanceMeters != null && ad.radiusMeters != null && ad.distanceMeters > ad.radiusMeters) {
            return "viewer is ${ad.distanceMeters.toInt()}m from the target, outside the ${ad.radiusMeters}m radius"
        }
        return null
    }

    /**
     * Inserts at most one sponsored item after every [every] organic items. Sponsored items are never first,
     * never consecutive, and a campaign appears at most once per page. Feeds smaller than [every] have no
     * natural insertion point, so one sponsored item closes the page — otherwise small feeds would never
     * show a single ad and approved campaigns would be invisible to most owners.
     */
    fun <T, A> interleave(organic: List<T>, ads: List<A>, campaignOf: (A) -> UUID, every: Int = SPONSORED_EVERY): List<FeedSlot<T, A>> {
        val queue = ads.distinctBy(campaignOf).iterator()
        val result = ArrayList<FeedSlot<T, A>>(organic.size + organic.size / every)
        var inserted = 0
        organic.forEachIndexed { index, item ->
            result += FeedSlot.Organic(item)
            if ((index + 1) % every == 0 && queue.hasNext()) {
                result += FeedSlot.Sponsored(queue.next())
                inserted++
            }
        }
        if (inserted == 0 && result.isNotEmpty() && queue.hasNext()) result += FeedSlot.Sponsored(queue.next())
        return result
    }
}
