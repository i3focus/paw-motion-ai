package com.pawmotionai.shared

object OpenAiModelSupport {

    /**
     * Reasoning families (o-series, gpt-5+) reject sampling parameters such as temperature/top_p —
     * only the API defaults are accepted, so the parameter must be omitted entirely. Non-reasoning
     * chat variants (gpt-5.x-chat-latest) and legacy families (gpt-4o, gpt-4.1) accept them.
     * Omitting the parameter is valid for every model, so unknown reasoning models degrade to
     * slightly less deterministic output instead of an HTTP 400.
     */
    fun supportsSamplingParameters(model: String): Boolean {
        val normalized = model.lowercase().trim()
        if (normalized.contains("-chat")) return true
        return !(normalized.startsWith("o1") || normalized.startsWith("o3") || normalized.startsWith("o4") || normalized.startsWith("gpt-5"))
    }
}
