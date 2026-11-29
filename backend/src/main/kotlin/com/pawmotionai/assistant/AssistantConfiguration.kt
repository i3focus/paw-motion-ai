package com.pawmotionai.assistant

import com.pawmotionai.configuration.OpenAiProperties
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
        openAiProperties: OpenAiProperties,
    ): AssistantProviderPort {
        val openai = openAiProperties.takeIf { it.isConfigured }
            ?.let { OpenAiAssistantProvider(it.apiKey.trim(), it.model, it.baseUrl, it.timeoutMs, mapper) }
        return DelegatingAssistantProvider(local, openai)
    }
}
