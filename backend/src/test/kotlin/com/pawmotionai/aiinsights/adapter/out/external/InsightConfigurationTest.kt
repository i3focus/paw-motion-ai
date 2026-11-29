package com.pawmotionai.aiinsights.adapter.out.external

import com.pawmotionai.aiinsights.InsightConfiguration
import com.pawmotionai.configuration.OpenAiProperties
import tools.jackson.databind.ObjectMapper
import kotlin.test.Test
import kotlin.test.assertTrue

class InsightConfigurationTest {

    private val configuration = InsightConfiguration()
    private val local = LocalRuleBasedInsightProvider()

    @Test
    fun `uses local rules when no api key is configured`() {
        val properties = OpenAiProperties().apply { apiKey = "" }
        assertTrue(configuration.insightProvider(local, ObjectMapper(), properties) is LocalRuleBasedInsightProvider)
    }

    @Test
    fun `uses openai when an api key is configured`() {
        val properties = OpenAiProperties().apply { apiKey = "sk-test" }
        assertTrue(configuration.insightProvider(local, ObjectMapper(), properties) is OpenAiInsightProvider)
    }

    @Test
    fun `blank key counts as unconfigured`() {
        val properties = OpenAiProperties().apply { apiKey = "   " }
        assertTrue(configuration.insightProvider(local, ObjectMapper(), properties) is LocalRuleBasedInsightProvider)
    }
}
