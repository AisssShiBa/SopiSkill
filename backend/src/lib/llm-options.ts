// Reasoning and the visible answer share the completion budget.
export function shortLlmOptions(defaultTokens: number, defaultTimeout: number, temperature: number, defaultModel = "deepseek-chat") {
    const model = process.env.LLM_MODEL?.trim() || defaultModel;
    return model.includes("reasoner")
        ? { completion: { model, max_tokens: 4096 }, timeout: 60_000 }
        : { completion: { model, max_tokens: defaultTokens, temperature }, timeout: defaultTimeout };
}
