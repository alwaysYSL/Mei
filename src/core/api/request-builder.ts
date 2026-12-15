import type { ChatParams, ProviderOptions } from "../db/types";

// Penyusun body /chat/completions (docs/BLUEPRINT.md 8.C).
// - Parameter kosong tidak dikirim. max_tokens tidak dikirim kecuali diisi pengguna.
// - Nama parameter mengikuti provider.options.
// - Parameter yang pernah ditolak model (overrides.rejectedParams) tidak dikirim lagi.

export interface WireMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export function buildChatBody(opts: {
  modelId: string;
  messages: WireMessage[];
  params: ChatParams;
  providerOptions: ProviderOptions;
  rejectedParams?: string[];
}): Record<string, unknown> {
  const { modelId, messages, params, providerOptions: po } = opts;
  const rejected = new Set(opts.rejectedParams ?? []);
  const body: Record<string, unknown> = { model: modelId, messages, stream: true };

  const put = (name: string, value: unknown) => {
    if (value === undefined || value === null || value === "") return;
    if (rejected.has(name)) return;
    body[name] = value;
  };

  put("temperature", params.temperature);
  put(po.maxTokensField, params.maxTokens);
  put(po.reasoningParam, params.reasoningEffort);
  if (po.streamUsage) put("stream_options", { include_usage: true });
  return body;
}
