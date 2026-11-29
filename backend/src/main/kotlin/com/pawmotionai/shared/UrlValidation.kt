package com.pawmotionai.shared

import java.net.URI

/** N3: URLs persistidas aceitam apenas http(s) com host nao vazio. */
object UrlValidation {
    fun isHttpUrl(value: String): Boolean {
        val uri = runCatching { URI(value.trim()) }.getOrNull() ?: return false
        val scheme = uri.scheme?.lowercase()
        return (scheme == "http" || scheme == "https") && !uri.host.isNullOrBlank()
    }

    /** Retorna o valor aparado (null se nulo/vazio); lanca 400 se nao for http(s) valida. */
    fun requireHttpUrlOrNull(field: String, value: String?): String? {
        val trimmed = value?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        if (!isHttpUrl(trimmed)) throw BadRequestException("$field must be a valid http:// or https:// URL")
        return trimmed
    }

    private val mediaPath = Regex("^/api/media/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")

    fun isHttpUrlOrMediaPath(value: String): Boolean = isHttpUrl(value) || mediaPath.matches(value.trim())

    /** Como requireHttpUrlOrNull, mas tambem aceita o caminho interno de midia enviada (/api/media/{id}). */
    fun requireHttpUrlOrMediaPath(field: String, value: String?): String? {
        val trimmed = value?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        if (!isHttpUrlOrMediaPath(trimmed)) throw BadRequestException("$field must be a valid http(s) URL or an uploaded media path")
        return trimmed
    }
}
