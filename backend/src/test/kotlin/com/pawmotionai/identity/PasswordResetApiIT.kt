package com.pawmotionai.identity

import com.pawmotionai.identity.domain.model.ResetTokenGenerator
import com.pawmotionai.support.ApiIntegrationTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.UUID

/**
 * ADR-0027 end-to-end: forgot -> reset -> session revocation. The raw token never reaches the test
 * (it only exists inside the emailed link), so tests re-point the stored hash at a known raw token —
 * the lookup path exercised afterwards is identical to production.
 */
class PasswordResetApiIT : ApiIntegrationTest() {

    /**
     * Each test method runs behind its own client IP so the per-IP auth rate limiter (10/min) never
     * couples independent tests; localhost is a trusted proxy in the local profile, so X-Forwarded-For
     * is honored exactly as in production.
     */
    private val testIp = "198.51.100.${nextIpSuffix()}"

    private companion object {
        val counter = java.util.concurrent.atomic.AtomicInteger(0)
        fun nextIpSuffix(): Int = (counter.getAndIncrement() % 250) + 1
    }
    private val rawHttp: HttpClient = HttpClient.newHttpClient()

    private fun callAsTestIp(method: String, path: String, body: Any): Response {
        val request = HttpRequest.newBuilder(URI.create("http://localhost:${environment.getProperty("local.server.port")}$path"))
            .header("Content-Type", "application/json")
            .header("X-Forwarded-For", testIp)
            .method(method, HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
            .build()
        val response = rawHttp.send(request, HttpResponse.BodyHandlers.ofString())
        return Response(response.statusCode(), response.body())
    }

    private fun registerViaApi(email: String, password: String = "OldPass1!"): String {
        val response = callAsTestIp("POST", "/api/auth/register",
            mapOf("email" to email, "password" to password, "displayName" to "Reset Tester"))
        expect(201, response)
        return json(response)["accessToken"].asString()
    }

    private fun forgot(email: String) = callAsTestIp("POST", "/api/auth/forgot-password", mapOf("email" to email))

    /** Re-points the newest stored reset token of the account at a known raw token and returns it. */
    private fun plantKnownToken(email: String): String {
        val rawToken = "known-${UUID.randomUUID()}"
        val updated = jdbc.update(
            """
            UPDATE password_reset_tokens SET token_hash = ?
            WHERE token_hash = (SELECT token_hash FROM password_reset_tokens t
                JOIN owners o ON o.id = t.subject_id WHERE o.email = ? ORDER BY t.created_at DESC LIMIT 1)
            """.trimIndent(), ResetTokenGenerator.hash(rawToken), email)
        check(updated == 1) { "expected one token row for $email" }
        return rawToken
    }

    private fun reset(token: String, newPassword: String = "NewPass1!") =
        callAsTestIp("POST", "/api/auth/reset-password", mapOf("token" to token, "newPassword" to newPassword))

    private fun login(email: String, password: String) =
        callAsTestIp("POST", "/api/auth/login", mapOf("email" to email, "password" to password))

    @Test
    fun `full reset flow revokes previous sessions and rotates the password`() {
        val email = "reset-${UUID.randomUUID()}@example.com"
        val originalJwt = registerViaApi(email)
        expect(200, call("GET", "/api/me", originalJwt))

        val forgotResponse = forgot(email)
        expect(200, forgotResponse)
        assertEquals(1, jdbc.queryForObject(
            "SELECT count(*) FROM password_reset_tokens t JOIN owners o ON o.id = t.subject_id WHERE o.email = ?",
            Int::class.java, email))
        // Only the hash is stored — the raw token must not appear anywhere in the row.
        val storedHash = jdbc.queryForObject(
            "SELECT t.token_hash FROM password_reset_tokens t JOIN owners o ON o.id = t.subject_id WHERE o.email = ?",
            String::class.java, email)!!
        assertEquals(64, storedHash.length)

        val rawToken = plantKnownToken(email)
        expect(200, reset(rawToken))

        // The reset bumped tokenVersion: the JWT minted at registration is revoked immediately (C-revocation).
        val revokedResponse = call("GET", "/api/me", originalJwt)
        assertEquals(401, revokedResponse.status, "pre-reset JWT must be rejected after the reset")

        assertEquals(401, login(email, "OldPass1!").status, "old password must stop working")
        val newLogin = login(email, "NewPass1!")
        expect(200, newLogin)
        expect(200, call("GET", "/api/me", json(newLogin)["accessToken"].asString()))
    }

    @Test
    fun `token is single-use`() {
        val email = "single-${UUID.randomUUID()}@example.com"
        registerViaApi(email)
        forgot(email)
        val rawToken = plantKnownToken(email)

        expect(200, reset(rawToken))
        val replay = reset(rawToken, "OtherPass1!")
        assertEquals(400, replay.status)
    }

    @Test
    fun `requesting a second token invalidates the first`() {
        val email = "chain-${UUID.randomUUID()}@example.com"
        registerViaApi(email)
        forgot(email)
        val firstToken = plantKnownToken(email)
        forgot(email)

        assertEquals(400, reset(firstToken).status, "the superseded token must be invalidated")
        val invalidated = jdbc.queryForObject(
            "SELECT count(*) FROM password_reset_tokens t JOIN owners o ON o.id = t.subject_id WHERE o.email = ? AND t.invalidated = true",
            Int::class.java, email)
        assertEquals(1, invalidated)
    }

    @Test
    fun `expired token is rejected`() {
        val email = "expired-${UUID.randomUUID()}@example.com"
        registerViaApi(email)
        forgot(email)
        val rawToken = plantKnownToken(email)
        jdbc.update(
            "UPDATE password_reset_tokens SET expires_at = now() - interval '1 minute' WHERE token_hash = ?",
            ResetTokenGenerator.hash(rawToken))

        assertEquals(400, reset(rawToken).status)
    }

    @Test
    fun `forgot-password returns the identical body for unknown and registered emails`() {
        val email = "known-${UUID.randomUUID()}@example.com"
        registerViaApi(email)

        val registered = forgot(email)
        val unknown = forgot("ghost-${UUID.randomUUID()}@example.com")

        assertEquals(200, registered.status)
        assertEquals(200, unknown.status)
        assertEquals(registered.body, unknown.body)
        assertNotEquals("", registered.body)
    }

    @Test
    fun `per-email budget allows three requests per hour then rejects with 429`() {
        val email = "limited-${UUID.randomUUID()}@example.com"

        repeat(3) { assertEquals(200, forgot(email).status) }
        assertEquals(429, forgot(email).status)
        // The budget is per email, independent of account existence — no enumeration oracle.
        val unknown = "unknown-limited-${UUID.randomUUID()}@example.com"
        repeat(3) { assertEquals(200, forgot(unknown).status) }
        assertEquals(429, forgot(unknown).status)
    }

    @Test
    fun `weak password is rejected with validation error`() {
        val email = "weak-${UUID.randomUUID()}@example.com"
        registerViaApi(email)
        forgot(email)
        val rawToken = plantKnownToken(email)

        val response = reset(rawToken, "weak")
        assertEquals(422, response.status)
        assertTrue(json(response)["detail"].asString().contains("must include"))
    }

    @Test
    fun `malformed token is rejected`() {
        assertEquals(400, reset("not-a-real-token").status)
    }

    @Test
    fun `partner accounts reset through the same endpoint`() {
        val email = "partner-reset-${UUID.randomUUID()}@example.com"
        val registerResponse = callAsTestIp("POST", "/api/partner/auth/register", mapOf(
            "email" to email, "password" to "OldPass1!", "displayName" to "Partner",
            "businessName" to "Happy Paws", "website" to null, "description" to null))
        expect(201, registerResponse)

        forgot(email)
        val subjectType = jdbc.queryForObject(
            "SELECT t.subject_type FROM password_reset_tokens t JOIN owners o ON o.id = t.subject_id WHERE o.email = ?",
            String::class.java, email)
        assertEquals("PARTNER", subjectType)

        val rawToken = plantKnownToken(email)
        expect(200, reset(rawToken))
        expect(200, callAsTestIp("POST", "/api/partner/auth/login", mapOf("email" to email, "password" to "NewPass1!")))
    }
}
