import type { Model, ModelMedia, ModelPricing, ProviderPreset } from "../../core/db/types";
import { presetOf } from "../providers/presets";

// Pemetaan respons /models ke tabel models (docs/BLUEPRINT.md 4.E, 8.A).
// Semua metadata opsional: `null` berarti tidak diketahui.

type Raw = Record<string, unknown>;

const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
const bool = (v: unknown) => (typeof v === "boolean" ? v : null);
const arr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function list(raw: unknown): Raw[] {
  if (Array.isArray(raw)) return raw as Raw[];
  const data = (raw as { data?: unknown })?.data;
  return Array.isArray(data) ? (data as Raw[]) : [];
}

function base(providerId: string, id: string, now: number): Model {
  return {
    id: `${providerId}::${id}`,
    providerId,
    modelId: id,
    name: id,
    ownedBy: null,
    contextLength: null,
    capabilities: { vision: null, reasoning: null, tools: null, fileInput: null },
    reasoningLevels: [],
    pricing: null,
    sunsetAt: null,
    source: "api",
    available: true,
    overrides: {},
    favorite: false,
    hidden: false,
    syncedAt: now,
    media: null,
  };
}

const ints = (v: unknown) => (Array.isArray(v) ? v.map(num).filter((x): x is number => x !== null) : undefined);
const strs = (v: unknown) => (Array.isArray(v) ? arr(v) : undefined);

/**
 * Model gambar/video (v1.11, docs/BLUEPRINT.md 15.W.10). Kenari menulis `endpoints` ("images",
 * "videos"), batas video, dan `pricing_lines`. Provider lain tanpa `endpoints`: hanya id model
 * gambar OpenAI yang dikenali (gpt-image, dall-e), karena tidak ada metadata lain yang bisa dipercaya.
 */
export function mapMedia(m: Raw, id: string): ModelMedia | null {
  let endpoints = arr(m.endpoints);
  if (!endpoints.length && /^(openai\/)?(gpt-image|dall-e)/i.test(id)) endpoints = ["images"];
  if (!endpoints.includes("images") && !endpoints.includes("videos")) return endpoints.length ? { endpoints, imageInput: null, prices: [] } : null;
  const input = arr((m.modalities as Raw | undefined)?.input);
  const prices = (Array.isArray(m.pricing_lines) ? (m.pricing_lines as Raw[]) : [])
    .filter((p) => p.endpoint === "images" || p.endpoint === "videos" || /output_(image|video)/.test(String(p.billable)))
    .flatMap((p) => {
      const microIdr = num(p.micro_idr);
      const unit = str(p.unit);
      return microIdr === null || !unit ? [] : [{ unit, variant: str(p.variant), microIdr }];
    });
  const media: ModelMedia = { endpoints, imageInput: input.length ? input.includes("image") : null, prices };
  const maxCount = num(m.image_max_count);
  if (maxCount) media.imageMaxCount = maxCount;
  const durations = ints(m.video_durations);
  if (durations?.length) media.videoDurations = durations;
  const res = strs(m.video_resolutions);
  if (res?.length) media.videoResolutions = res;
  const aspects = strs(m.video_aspects);
  if (aspects?.length) media.videoAspects = aspects;
  const refs = num(m.max_reference_images);
  if (refs !== null) media.maxReferenceImages = refs;
  if (m.video_extensions === true) media.videoExtensions = true;
  const op = str(m.video_operation);
  if (op) media.operation = op;
  return media;
}

/** Kenari: metadata lengkap (lihat docs/phase-0-findings.md). */
export function mapKenari(raw: unknown, providerId: string, now = Date.now()): Model[] {
  return list(raw).flatMap((m) => {
    const id = str(m.id);
    if (!id) return [];
    const out = base(providerId, id, now);
    const input = arr((m.modalities as Raw | undefined)?.input);
    const p = m.pricing as Raw | undefined;
    const pricing: ModelPricing | null = p
      ? { free: p.free === true, currency: str(p.currency), input: num(p.input), output: num(p.output), unit: str(p.unit) }
      : null;
    const sunset = num(m.sunset_at);
    out.name = str(m.name) ?? id;
    out.ownedBy = str(m.owned_by);
    out.contextLength = num(m.context_length);
    out.capabilities = {
      vision: input.length ? input.includes("image") : null,
      reasoning: bool(m.reasoning),
      tools: bool(m.tool_call),
      fileInput: input.length ? input.includes("file") || input.includes("pdf") : null,
    };
    out.reasoningLevels = arr(m.supported_reasoning_levels);
    out.pricing = pricing;
    out.sunsetAt = sunset === null ? null : sunset < 1e12 ? sunset * 1000 : sunset;
    out.media = mapMedia(m, id);
    return [out];
  });
}

/** Provider lain: field standar OpenAI, ditambah field OpenRouter jika ada. */
export function mapGeneric(raw: unknown, providerId: string, now = Date.now()): Model[] {
  return list(raw).flatMap((m) => {
    const id = str(m.id);
    if (!id) return [];
    const out = base(providerId, id, now);
    out.name = str(m.name) ?? id;
    out.ownedBy = str(m.owned_by);
    out.contextLength = num(m.context_length) ?? num((m.top_provider as Raw | undefined)?.context_length);
    const arch = m.architecture as Raw | undefined;
    const input = arr(arch?.input_modalities);
    if (input.length) {
      out.capabilities.vision = input.includes("image");
      out.capabilities.fileInput = input.includes("file");
    }
    const params = arr(m.supported_parameters);
    if (params.length) {
      out.capabilities.reasoning = params.includes("reasoning") || params.includes("include_reasoning");
      out.capabilities.tools = params.includes("tools");
    }
    const p = m.pricing as Raw | undefined;
    if (p) {
      const prompt = num(p.prompt);
      const completion = num(p.completion);
      const free = (prompt === 0 && completion === 0) || /:free$/.test(id);
      out.pricing = { free, currency: "USD", input: prompt, output: completion, unit: "per_token" };
    } else if (/:free$/.test(id)) {
      out.pricing = { free: true, currency: null, input: null, output: null, unit: null };
    }
    out.media = mapMedia(m, id);
    return [out];
  });
}

export function mapModels(preset: ProviderPreset, raw: unknown, providerId: string): Model[] {
  return presetOf(preset).mapper === "kenari" ? mapKenari(raw, providerId) : mapGeneric(raw, providerId);
}

/** Kemampuan efektif: override pengguna lebih dulu, lalu metadata. */
export function effectiveCapabilities(m: Model) {
  return { ...m.capabilities, ...(m.overrides.capabilities ?? {}) };
}

export function isFree(m: Model): boolean {
  return m.pricing?.free === true;
}

/** Model yang hanya membuat gambar/video (tidak melayani chat): tidak tampil di pemilih model chat. */
export function isMediaOnly(m: Model): boolean {
  return !!m.media && m.media.endpoints.length > 0 && !m.media.endpoints.includes("chat");
}
