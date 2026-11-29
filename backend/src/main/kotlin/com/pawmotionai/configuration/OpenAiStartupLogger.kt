package com.pawmotionai.configuration

import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component

/**
 * Startup visibility for the OpenAI integration (D-009). AI features silently degrade to deterministic local
 * providers when the key is missing or calls fail, so operators need one unmistakable log line at boot telling
 * which mode is active. Never logs the key itself.
 */
@Component
class OpenAiStartupLogger(properties: OpenAiProperties) {
    init {
        if (properties.isConfigured) {
            log.info("OpenAI integration ACTIVE: model='{}', baseUrl='{}' - assistant chat and insights will try OpenAI first",
                properties.model, properties.baseUrl)
        } else {
            log.warn("OpenAI integration DISABLED: OPENAI_API_KEY is empty - assistant chat and insights use " +
                "deterministic local providers only. Set OPENAI_API_KEY to enable AI-generated responses.")
        }
    }

    private companion object {
        val log = LoggerFactory.getLogger(OpenAiStartupLogger::class.java)
    }
}
