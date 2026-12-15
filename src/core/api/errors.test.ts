import { describe, expect, it } from "vitest";
import { mapHttpError } from "./errors";

// Body error di bawah ini diambil dari respons Kenari sungguhan (docs/phase-0-findings.md).

describe("mapHttpError", () => {
  it("401 teks biasa → auth", () => {
    expect(mapHttpError(401, "invalid key", null)).toMatchObject({ code: "auth", message: "invalid key", status: 401 });
  });

  it("model tidak ada (400 + model_not_found) → model_not_found", () => {
    const body = '{"error":{"code":"model_not_found","message":"model not found: x","param":null,"type":"model_not_found"}}';
    expect(mapHttpError(400, body, null).code).toBe("model_not_found");
  });

  it("429 free_quota_rpm → rate_limit dengan retryAfter", () => {
    const body = '{"error":{"code":"free_quota_rpm","message":"free-model rate limit reached; slow down and retry","param":null,"type":"rate_limit_exceeded"}}';
    expect(mapHttpError(429, body, "18")).toMatchObject({ code: "rate_limit", retryAfter: 18 });
  });

  it("400 parameter → bad_param dengan nama parameter yang ditolak", () => {
    const body = '{"error":{"code":"bad_request","message":"temperature must be in [0, 2]","param":null,"type":"bad_request"}}';
    expect(mapHttpError(400, body, null)).toMatchObject({ code: "bad_param", rejectedParam: "temperature", message: "temperature must be in [0, 2]" });
  });

  it("parameter reasoning_effort dikenali sebelum 'reasoning'", () => {
    expect(mapHttpError(400, '{"error":{"message":"unsupported parameter: reasoning_effort"}}', null).rejectedParam).toBe("reasoning_effort");
  });

  it("402 → credit, 5xx → server, 404 → model_not_found", () => {
    expect(mapHttpError(402, "", null).code).toBe("credit");
    expect(mapHttpError(503, "upstream down", null).code).toBe("server");
    expect(mapHttpError(404, "not found", null).code).toBe("model_not_found");
  });
});
