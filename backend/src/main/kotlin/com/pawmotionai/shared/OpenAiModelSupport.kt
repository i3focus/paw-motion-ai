package com.pawmotionai.shared

import tools.jackson.databind.ObjectMapper

object OpenAiModelSupport {

    /**
     * Reasoning families (o-series, gpt-5+) reject sampling parameters such as temperature/top_p —
     * only the API defaults are accepted, so the parameter must be omitted entirely. Non-reasoning
     * chat variants and legacy families (gpt-4o, gpt-4.1) accept them. When in doubt the adaptive
     * retry in the providers strips whatever the API rejects, so a wrong guess here never breaks a request.
     */
    fun supportsSamplingParameters(model: String): Boolean {
        val normalized = model.lowercase().trim()
        if (normalized.contains("-chat")) return true
        return !(normalized.startsWith("o1") || normalized.startsWith("o3") || normalized.startsWith("o4") || normalized.startsWith("gpt-5"))
    }

    /**
     * Parameters that are safe to drop when the API rejects them as unsupported for a model. They are all
     * optional tuning knobs — required contract fields (model, messages, response_format) are never dropped.
     */
    private val DROPPABLE_PARAMETERS = setOf(
        "temperature", "top_p", "presence_penalty", "frequency_penalty",
        "logprobs", "logit_bias", "stop", "max_tokens", "max_completion_tokens",
    )

    /**
     * Extracts the rejected parameter name from an OpenAI 400 error body ("Unsupported parameter/value …"),
     * or null when the error is something else (auth, quota, malformed request) — those must not be retried.
     * The full error body is required here: the param field sits after the message, past the truncated
     * length used in exception strings.
     */
    fun unsupportedDroppableParameter(errorBody: String, mapper: ObjectMapper): String? {
        val error = runCatching { mapper.readTree(errorBody)["error"] }.getOrNull() ?: return null
        val message = error.get("message")?.takeIf { it.isTextual }?.asString() ?: return null
        if (!message.startsWith("Unsupported")) return null
        val param = error["param"]?.takeIf { it.isTextual }?.asString() ?: return null
        return param.takeIf { it in DROPPABLE_PARAMETERS }
    }
}
