export interface ImageInput {
  /** Base64, without a data: prefix. */
  data: string;
  /** image/jpeg, image/png or image/webp. */
  mime: string;
}

export interface CompletionRequest {
  model: string;
  system: string;
  prompt: string;
  /** Pictures sent before the prompt (bill photos…). */
  images?: ImageInput[];
  maxTokens: number;
  temperature: number;
  json: boolean;
  timeoutMs: number;
  apiKey: string;
}

export interface CompletionResult {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
}

export type ProviderName = 'anthropic' | 'openai' | 'gemini';

export const DEFAULT_MODELS: Record<ProviderName, { write: string; fast: string }> = {
  anthropic: { write: 'claude-sonnet-5-5', fast: 'claude-haiku-5-5' },
  openai: { write: 'gpt-4.1', fast: 'gpt-4.1-mini' },
  gemini: { write: 'gemini-2.5-pro', fast: 'gemini-2.5-flash' },
};

async function post(url: string, headers: Record<string, string>, body: unknown, timeoutMs: number) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!res.ok) {
    const msg = data?.error?.message ?? data?.message ?? `HTTP ${res.status}`;
    throw new Error(`${res.status}: ${msg}`);
  }
  return data;
}

/** Plain HTTP calls to each provider, so switching providers is a config change, not a code change. */
export const PROVIDERS: Record<ProviderName, (r: CompletionRequest) => Promise<CompletionResult>> = {
  async anthropic(r) {
    const d = await post(
      'https://api.anthropic.com/v1/messages',
      { 'x-api-key': r.apiKey, 'anthropic-version': '2023-06-01' },
      {
        model: r.model,
        max_tokens: r.maxTokens,
        temperature: r.temperature,
        system: r.system,
        messages: [
          {
            role: 'user',
            content: r.images?.length
              ? [...r.images.map((i) => ({ type: 'image', source: { type: 'base64', media_type: i.mime, data: i.data } })), { type: 'text', text: r.prompt }]
              : r.prompt,
          },
        ],
      },
      r.timeoutMs,
    );
    const text = (d.content ?? []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('');
    return { text, inputTokens: d.usage?.input_tokens, outputTokens: d.usage?.output_tokens };
  },

  async openai(r) {
    const d = await post(
      'https://api.openai.com/v1/chat/completions',
      { Authorization: `Bearer ${r.apiKey}` },
      {
        model: r.model,
        max_tokens: r.maxTokens,
        temperature: r.temperature,
        response_format: r.json ? { type: 'json_object' } : undefined,
        messages: [
          { role: 'system', content: r.system },
          {
            role: 'user',
            content: r.images?.length
              ? [...r.images.map((i) => ({ type: 'image_url', image_url: { url: `data:${i.mime};base64,${i.data}` } })), { type: 'text', text: r.prompt }]
              : r.prompt,
          },
        ],
      },
      r.timeoutMs,
    );
    return { text: d.choices?.[0]?.message?.content ?? '', inputTokens: d.usage?.prompt_tokens, outputTokens: d.usage?.completion_tokens };
  },

  async gemini(r) {
    const d = await post(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(r.model)}:generateContent`,
      { 'x-goog-api-key': r.apiKey },
      {
        systemInstruction: { parts: [{ text: r.system }] },
        contents: [{ role: 'user', parts: [...(r.images ?? []).map((i) => ({ inline_data: { mime_type: i.mime, data: i.data } })), { text: r.prompt }] }],
        generationConfig: {
          maxOutputTokens: r.maxTokens,
          temperature: r.temperature,
          responseMimeType: r.json ? 'application/json' : undefined,
        },
      },
      r.timeoutMs,
    );
    const text = (d.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
    return { text, inputTokens: d.usageMetadata?.promptTokenCount, outputTokens: d.usageMetadata?.candidatesTokenCount };
  },
};
