package com.pawmotionai.configuration

import org.springframework.beans.factory.annotation.Value
import org.slf4j.LoggerFactory
import org.springframework.cache.Cache
import org.springframework.cache.annotation.CachingConfigurer
import org.springframework.cache.annotation.EnableCaching
import org.springframework.cache.interceptor.CacheErrorHandler
import org.springframework.core.Ordered
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.data.redis.cache.RedisCacheConfiguration
import org.springframework.data.redis.cache.RedisCacheManager
import org.springframework.data.redis.connection.RedisConnectionFactory
import org.springframework.data.redis.serializer.GenericJacksonJsonRedisSerializer
import org.springframework.data.redis.serializer.RedisSerializationContext.SerializationPair
import tools.jackson.databind.jsontype.BasicPolymorphicTypeValidator
import java.time.Duration

/**
 * Redis-backed read cache (C1). GET paths are cached by the resource id — ownerId:petId composite when the
 * resource is owner-scoped, so a cache hit can never bypass the ownership check; mutations evict the same key.
 * The TTL is only the worst-case staleness bound for cross-module effects (e.g. follower counters).
 *
 * Values are JSON with embedded type info restricted to app/JDK value types, so cached DTOs survive
 * refactoring-unrelated redeploys and never deserialize into unexpected classes.
 */
@Configuration
// Cache interceptor runs OUTSIDE the transaction interceptor: reads skip the tx entirely on hits and
// evictions execute after commit, so a concurrent read cannot repopulate pre-commit data.
@EnableCaching(order = Ordered.LOWEST_PRECEDENCE - 1)
class CacheConfiguration {

    @Bean
    fun cacheManager(
        connectionFactory: RedisConnectionFactory,
        @Value("\${app.cache.ttl-seconds:900}") ttlSeconds: Long,
        @Value("\${app.cache.profile-ttl-seconds:300}") profileTtlSeconds: Long,
        @Value("\${app.cache.key-prefix:pawmotion}") keyPrefix: String,
    ): RedisCacheManager {
        val typeValidator = BasicPolymorphicTypeValidator.builder()
            .allowIfSubType("com.pawmotionai.")
            .allowIfSubType("java.util.")
            .allowIfSubType("java.time.")
            .allowIfSubType("java.lang.")
            .allowIfSubType("java.math.")
            .allowIfSubType("kotlin.")
            .build()
        val serializer = GenericJacksonJsonRedisSerializer.builder()
            .enableDefaultTyping(typeValidator)
            .build()
        val base = RedisCacheConfiguration.defaultCacheConfig()
            .prefixCacheNameWith("$keyPrefix:")
            .serializeValuesWith(SerializationPair.fromSerializer(serializer))
            .disableCachingNullValues()
        return RedisCacheManager.builder(connectionFactory)
            .cacheDefaults(base.entryTtl(Duration.ofSeconds(ttlSeconds)))
            .withInitialCacheConfigurations(
                mapOf(
                    // Viewer-specific social aggregate (follower counts, XP, badges) — fresher than owner-owned resources.
                    CacheNames.PET_PROFILE to base.entryTtl(Duration.ofSeconds(profileTtlSeconds)),
                ),
            )
            .build()
    }
}

/**
 * Cache failures must never take down the API (C1/N-resilience): if Redis is unreachable or a value fails to
 * serialize, the operation degrades to a plain database hit — same behavior as before the cache existed.
 */
class LenientCacheErrorHandler : CacheErrorHandler {
    private val log = LoggerFactory.getLogger(LenientCacheErrorHandler::class.java)

    override fun handleCacheGetError(exception: RuntimeException, cache: Cache, key: Any) {
        log.warn("cache get failed cache={} key={}: {}", cache.name, key, exception.message)
    }

    override fun handleCachePutError(exception: RuntimeException, cache: Cache, key: Any, value: Any?) {
        log.warn("cache put failed cache={} key={}: {}", cache.name, key, exception.message)
    }

    override fun handleCacheEvictError(exception: RuntimeException, cache: Cache, key: Any) {
        log.warn("cache evict failed cache={} key={}: {}", cache.name, key, exception.message)
    }

    override fun handleCacheClearError(exception: RuntimeException, cache: Cache) {
        log.warn("cache clear failed cache={}: {}", cache.name, exception.message)
    }
}

@Configuration
class CacheErrorConfiguration : CachingConfigurer {
    override fun errorHandler(): CacheErrorHandler = LenientCacheErrorHandler()
}

object CacheNames {
    const val PET = "pet"
    const val PETS_BY_OWNER = "petsByOwner"
    const val HEALTH_PASSPORT = "healthPassport"
    const val PET_PROFILE = "petProfile"
}
