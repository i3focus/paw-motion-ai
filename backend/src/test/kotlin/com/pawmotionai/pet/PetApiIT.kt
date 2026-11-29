package com.pawmotionai.pet

import com.pawmotionai.support.ApiIntegrationTest
import org.junit.jupiter.api.Test
import java.io.ByteArrayOutputStream
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.UUID
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class PetApiIT : ApiIntegrationTest() {

    private val png = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A) + ByteArray(64) { it.toByte() }

    private fun upload(session: Session): Response {
        val boundary = "petlife-${UUID.randomUUID()}"
        val body = ByteArrayOutputStream().apply {
            write("--$boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"pet.png\"\r\nContent-Type: image/png\r\n\r\n".toByteArray())
            write(png)
            write("\r\n--$boundary--\r\n".toByteArray())
        }.toByteArray()
        val request = HttpRequest.newBuilder(URI.create("http://localhost:${environment.getProperty("local.server.port")}/api/media"))
            .header("Authorization", "Bearer ${session.token}")
            .header("Content-Type", "multipart/form-data; boundary=$boundary")
            .POST(HttpRequest.BodyPublishers.ofByteArray(body)).build()
        val response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString())
        return Response(response.statusCode(), response.body())
    }

    @Test
    fun `pet profile fields round trip through create list and edit`() {
        val ana = registerOwner("Ana")
        val media = expect(201, upload(ana))
        val avatarUrl = media["url"].asString()

        val created = expect(201, call("POST", "/api/pets", ana.token, mapOf(
            "name" to "Luna", "species" to "dog", "size" to "medium", "breed" to "Retriever",
            "activityPreference" to "Daily walks", "avatarUrl" to avatarUrl, "bio" to "Loves the park",
        )))
        val petId = created["id"].asString()
        assertEquals(avatarUrl, created["avatarUrl"].asString())
        assertEquals("Loves the park", created["bio"].asString())

        val listed = expect(200, call("GET", "/api/pets", ana.token)).elements().first { it["id"].asString() == petId }
        assertEquals(avatarUrl, listed["avatarUrl"].asString())
        assertEquals("Loves the park", listed["bio"].asString())

        val preserved = expect(200, call("PATCH", "/api/pets/$petId", ana.token, mapOf(
            "name" to "Luna Belle", "species" to "dog", "size" to "large", "breed" to "Golden Retriever",
            "activityPreference" to "Runs",
        )))
        assertEquals("Luna Belle", preserved["name"].asString())
        assertEquals(avatarUrl, preserved["avatarUrl"].asString())
        assertEquals("Loves the park", preserved["bio"].asString())

        val cleared = expect(200, call("PATCH", "/api/pets/$petId", ana.token, mapOf(
            "name" to "Luna Belle", "species" to "dog", "size" to "large", "breed" to "Golden Retriever",
            "activityPreference" to "Runs", "avatarUrl" to "", "bio" to "",
        )))
        assertTrue(cleared["avatarUrl"] == null || cleared["avatarUrl"].isNull)
        assertTrue(cleared["bio"] == null || cleared["bio"].isNull)
    }
}
