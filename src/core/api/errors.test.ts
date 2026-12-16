import { describe, expect, it } from "vitest";
import { findRejectedParam, mapHttpError } from "./errors";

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

  it("400 parameter → bad_param dengan pesan gateway", () => {
    const body = '{"error":{"code":"bad_request","message":"temperature must be in [0, 2]","param":null,"type":"bad_request"}}';
    expect(mapHttpError(400, body, null)).toMatchObject({ code: "bad_param", message: "temperature must be in [0, 2]" });
  });

  it("429 insufficient_quota → credit, bukan rate_limit", () => {
    expect(mapHttpError(429, '{"error":{"code":"insufficient_quota","type":"insufficient_quota","message":"You exceeded your current quota"}}', null).code).toBe("credit");
  });

  it("402 → credit, 5xx → server, 404 → model_not_found", () => {
    expect(mapHttpError(402, "", null).code).toBe("credit");
    expect(mapHttpError(503, "upstream down", null).code).toBe("server");
    expect(mapHttpError(404, "not found", null).code).toBe("model_not_found");
  });
});

describe("findRejectedParam", () => {
  it("hanya parameter yang dikirim", () => {
    expect(findRejectedParam("temperature must be in [0, 2]", ["model", "messages", "temperature"])).toBe("temperature");
    expect(findRejectedParam("temperature must be in [0, 2]", ["model", "messages"])).toBeUndefined();
  });

  it("parameter yang disebut setelah 'unsupported parameter', bukan penggantinya", () => {
    const msg = "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.";
    expect(findRejectedParam(msg, ["max_tokens"])).toBe("max_tokens");
    expect(findRejectedParam(msg, ["max_completion_tokens"])).toBeUndefined();
  });

  it("'reasoning' tidak cocok di dalam 'reasoning_effort'", () => {
    expect(findRejectedParam("unknown field reasoning_effort", ["reasoning", "reasoning_effort"])).toBe("reasoning_effort");
    expect(findRejectedParam("unknown field reasoning_effort", ["reasoning"])).toBeUndefined();
  });

  it("bukan parameter opsional → tidak diulang", () => {
    expect(findRejectedParam("messages must not be empty", ["messages"])).toBeUndefined();
  });
});
