package com.pawmotionai.configuration

import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.stereotype.Component
import org.springframework.validation.annotation.Validated

/**
 * Shared OpenAI integration settings (D-009): one key powers every AI feature (assistant chat, insights).
 * Empty key = deterministic local providers only; with a key, OpenAI is tried first and any failure
 * (quota, network, parse) degrades gracefully to the local fallback.
 */
@Component
@ConfigurationProperties(prefix = "app.openai")
@Validated
class OpenAiProperties {
    var apiKey: String = ""
    var model: String = "gpt-4o-mini"
    var baseUrl: String = "https://api.openai.com"
    var timeoutMs: Long = 10000

    val isConfigured: Boolean get() = apiKey.isNotBlank()
}
