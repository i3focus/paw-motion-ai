package com.pawmotionai.configuration

import com.pawmotionai.support.ApiIntegrationTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.cache.CacheManager

/**
 * Verifies the Redis read cache end-to-end against a real Redis container: entries exist after GETs
 * (proving JSON round-trip of DTOs with UUID/LocalDate/Instant/BigDecimal/enum types), and every mutation
 * evicts the key so writes are never masked by stale reads.
 */
class CacheApiIT : ApiIntegrationTest() {

    @Autowired
    protected lateinit var cacheManager: CacheManager

    private fun cached(cache: String, key: String): Any? = cacheManager.getCache(cache)?.get(key)?.get()

    @Test
    fun `pet detail is cached after read and evicted on update`() {
        val owner = registerOwner()
        val petId = createPet(owner)
        val key = "${owner.ownerId}:$petId"

        val first = expect(200, call("GET", "/api/pets/$petId", owner.token))
        assertNotNull(cached(CacheNames.PET, key), "pet detail should be in Redis after the first read")

        val second = expect(200, call("GET", "/api/pets/$petId", owner.token))
        assertEquals(first.toString(), second.toString(), "cached read must round-trip identical data")

        expect(200, call("PATCH", "/api/pets/$petId", owner.token, mapOf(
            "name" to "Renamed", "species" to "dog", "size" to "medium")))
        assertNull(cached(CacheNames.PET, key), "update must evict the pet detail cache entry")

        val reread = expect(200, call("GET", "/api/pets/$petId", owner.token))
        assertEquals("Renamed", reread["name"].asString())
    }

    @Test
    fun `owner pet list is cached and evicted on create`() {
        val owner = registerOwner()
        val key = owner.ownerId.toString()

        expect(200, call("GET", "/api/pets", owner.token))
        assertNotNull(cached(CacheNames.PETS_BY_OWNER, key), "pet list should be cached after the first read")

        createPet(owner, "CacheDog")
        assertNull(cached(CacheNames.PETS_BY_OWNER, key), "create must evict the owner pet list")

        val list = expect(200, call("GET", "/api/pets", owner.token))
        assertEquals(1, list.size())
    }

    @Test
    fun `health passport is cached and evicted on record creation`() {
        val owner = registerOwner()
        val petId = createPet(owner)
        val key = "${owner.ownerId}:$petId"

        val first = expect(200, call("GET", "/api/pets/$petId/health", owner.token))
        assertNotNull(cached(CacheNames.HEALTH_PASSPORT, key), "passport should be cached after the first read")
        // Round-trip covers LocalDate, enums and empty collections.
        val second = expect(200, call("GET", "/api/pets/$petId/health", owner.token))
        assertEquals(first.toString(), second.toString())

        expect(201, call("POST", "/api/pets/$petId/health/records", owner.token, mapOf(
            "type" to "VACCINE", "name" to "Rabies", "dueOn" to "2027-01-10")))
        assertNull(cached(CacheNames.HEALTH_PASSPORT, key), "record creation must evict the passport")

        val reloaded = expect(200, call("GET", "/api/pets/$petId/health", owner.token))
        assertEquals(1, reloaded["records"].size())
    }

    @Test
    fun `pet profile is cached per viewer and evicted for that viewer on follow`() {
        val author = registerOwner("author")
        val viewer = registerOwner("viewer")
        val petId = createPet(author)
        val key = "${viewer.ownerId}:$petId"

        expect(200, call("GET", "/api/pets/$petId/profile", viewer.token))
        assertNotNull(cached(CacheNames.PET_PROFILE, key), "profile should be cached per viewer")
        val before = expect(200, call("GET", "/api/pets/$petId/profile", viewer.token))
        assertEquals(false, before["following"].asBoolean())

        expect(200, call("PUT", "/api/pets/$petId/follow", viewer.token))
        assertNull(cached(CacheNames.PET_PROFILE, key), "follow must evict the viewer profile entry")

        val after = expect(200, call("GET", "/api/pets/$petId/profile", viewer.token))
        assertEquals(true, after["following"].asBoolean())
    }

    @Test
    fun `cache cannot bypass ownership checks`() {
        val owner = registerOwner("owner")
        val intruder = registerOwner("intruder")
        val petId = createPet(owner)

        expect(200, call("GET", "/api/pets/$petId", owner.token))
        assertNotNull(cached(CacheNames.PET, "${owner.ownerId}:$petId"))
        // The intruder has no cache entry under their own composite key and must still get 404.
        expect(404, call("GET", "/api/pets/$petId", intruder.token))
        assertNull(cached(CacheNames.PET, "${intruder.ownerId}:$petId"))
        // Health passport answers 403 (not 404) for another owner's pet — either way, never a cache hit leak.
        expect(403, call("GET", "/api/pets/$petId/health", intruder.token))
    }
}
