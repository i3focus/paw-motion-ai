package com.pawmotionai.aiinsights

import com.pawmotionai.aiinsights.adapter.out.external.LocalRuleBasedInsightProvider
import com.pawmotionai.aiinsights.adapter.out.external.OpenAiInsightProvider
import com.pawmotionai.aiinsights.application.port.out.AiInsightProviderPort
import com.pawmotionai.configuration.OpenAiProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Primary
import tools.jackson.databind.ObjectMapper

@Configuration
class InsightConfiguration {

    /**
     * Primary insight provider: OpenAI when a key is configured, otherwise the deterministic local rules.
     * The use case itself degrades any provider failure to the deterministic fallback draft (D-009).
     */
    @Bean
    @Primary
    fun insightProvider(
        local: LocalRuleBasedInsightProvider,
        mapper: ObjectMapper,
        openAiProperties: OpenAiProperties,
    ): AiInsightProviderPort =
        if (openAiProperties.isConfigured) {
            OpenAiInsightProvider(
                openAiProperties.apiKey.trim(), openAiProperties.model, openAiProperties.baseUrl,
                openAiProperties.timeoutMs, mapper)
        } else {
            local
        }
}
