package com.pawmotionai.assistant

import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Primary
import tools.jackson.databind.ObjectMapper

@Configuration
class AssistantConfiguration {

    /** Primary provider: OpenAI when a key is configured, always degrading to the deterministic local assistant. */
    @Bean
    @Primary
    fun assistantProvider(
        local: LocalAssistantProvider,
        mapper: ObjectMapper,
        @Value("\${app.assistant.openai.api-key:}") apiKey: String,
        @Value("\${app.assistant.openai.model:gpt-4o-mini}") model: String,
        @Value("\${app.assistant.openai.base-url:https://api.openai.com}") baseUrl: String,
        @Value("\${app.assistant.openai.timeout-ms:10000}") timeoutMs: Long,
    ): AssistantProviderPort {
        val openai = apiKey.trim().takeIf { it.isNotEmpty() }?.let { OpenAiAssistantProvider(it, model, baseUrl, timeoutMs, mapper) }
        return DelegatingAssistantProvider(local, openai)
    }
}
