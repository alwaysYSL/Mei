// Tipe data lokal. Sumber: docs/BLUEPRINT.md bagian 7.

export type ProviderPreset = "kenari" | "custom";

export interface ProviderOptions {
  maxTokensField: "max_tokens" | "max_completion_tokens";
  streamUsage: boolean;
  reasoningParam: string;
}

export interface ConnectionCheck {
  at: number;
  models: "ok" | "cors" | "error";
  auth: "ok" | "error" | "skipped";
  stream: "ok" | "error" | "skipped";
  message?: string;
}

export interface Provider {
  id: string;
  name: string;
  preset: ProviderPreset;
  baseUrl: string;
  enabled: boolean;
  options: ProviderOptions;
  lastCheck: ConnectionCheck | null;
  createdAt: number;
  updatedAt: number;
}

/** `null` berarti tidak diketahui. */
export interface ModelCapabilities {
  vision: boolean | null;
  reasoning: boolean | null;
  tools: boolean | null;
  fileInput: boolean | null;
}

export interface ModelPricing {
  free: boolean;
  currency: string | null;
  input: number | null;
  output: number | null;
  unit: string | null;
}

/** Override dari pengguna atau dari fallback parameter (blueprint 8.C). */
export interface ModelOverrides {
  capabilities?: Partial<ModelCapabilities>;
  /** Parameter yang pernah ditolak model ini dan tidak dikirim lagi. */
  rejectedParams?: string[];
}

export interface Model {
  /** `${providerId}::${modelId}` */
  id: string;
  providerId: string;
  modelId: string;
  name: string;
  ownedBy: string | null;
  contextLength: number | null;
  capabilities: ModelCapabilities;
  reasoningLevels: string[];
  pricing: ModelPricing | null;
  sunsetAt: number | null;
  source: "api" | "manual";
  available: boolean;
  overrides: ModelOverrides;
  favorite: boolean;
  hidden: boolean;
  syncedAt: number;
}

export type Persona = "mei" | "neutral";

export interface ChatParams {
  temperature?: number;
  maxTokens?: number;
  reasoningEffort?: string;
}

export interface Conversation {
  id: string;
  title: string;
  titleSource: "auto" | "user";
  /** `models.id` untuk pesan berikutnya. */
  modelRef: string | null;
  persona: Persona;
  customInstructions: string;
  params: ChatParams;
  /** Pesan terakhir di cabang yang sedang tampil. */
  currentLeafId: string | null;
  pinned: boolean;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export type MessageStatus = "complete" | "streaming" | "stopped" | "interrupted" | "error";

export interface TokenUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface MessageError {
  code: string;
  message: string;
}

export interface Message {
  id: string;
  conversationId: string;
  /** `null` untuk pesan pertama. Tidak di-index karena IndexedDB tidak meng-index null. */
  parentId: string | null;
  role: "user" | "assistant";
  content: string;
  reasoning: string | null;
  status: MessageStatus;
  error: MessageError | null;
  finishReason: string | null;
  providerId: string | null;
  modelId: string | null;
  usage: TokenUsage | null;
  createdAt: number;
  updatedAt: number;
}

export interface AppSetting<T = unknown> {
  key: string;
  value: T;
  updatedAt: number;
}
