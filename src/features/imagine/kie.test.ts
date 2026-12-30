import { describe, expect, it } from "vitest";
import { KieError, parseRecord, retryable, unwrap } from "./kie";

describe("unwrap", () => {
  it("code 200 → data", () => {
    expect(unwrap<{ taskId: string }>(200, '{"code":200,"msg":"success","data":{"taskId":"abc"}}')).toEqual({ taskId: "abc" });
  });

  it("error bisnis dengan HTTP 200 → KieError", () => {
    try {
      unwrap(200, '{"code":402,"msg":"Credits insufficient","data":null}');
      throw new Error("no throw");
    } catch (e) {
      expect(e).toBeInstanceOf(KieError);
      expect((e as KieError).code).toBe(402);
      expect((e as KieError).message).toMatch(/Kredit kie.ai tidak cukup/);
    }
  });

  it("pesan kie.ai dipakai untuk error validasi", () => {
    expect(() => unwrap(200, '{"code":422,"msg":"aspect_ratio is invalid","data":null}')).toThrow("aspect_ratio is invalid");
  });

  it("body bukan JSON → status HTTP", () => {
    try {
      unwrap(502, "<html>Bad gateway</html>");
    } catch (e) {
      expect((e as KieError).code).toBe(502);
    }
  });
});

describe("parseRecord", () => {
  it("resultJson berupa string", () => {
    const r = parseRecord({ state: "success", resultJson: '{"resultUrls":["https://tempfile.aiquickdraw.com/r/a.jpg","https://tempfile.aiquickdraw.com/r/b.jpg"]}', creditsConsumed: 4, failCode: null, failMsg: "" });
    expect(r).toEqual({ state: "success", resultUrls: ["https://tempfile.aiquickdraw.com/r/a.jpg", "https://tempfile.aiquickdraw.com/r/b.jpg"], failCode: null, failMsg: null, credits: 4 });
  });

  it("objek response dipakai jika ada", () => {
    const r = parseRecord({ state: "success", resultJson: "", response: { resultUrls: ["https://x.test/v.mp4"] } });
    expect(r.resultUrls).toEqual(["https://x.test/v.mp4"]);
  });

  it("tugas gagal; URL non-https diabaikan", () => {
    const r = parseRecord({ state: "fail", resultJson: '{"resultUrls":["http://insecure/a.jpg"]}', failCode: "400", failMsg: "Sensitive words detected" });
    expect(r.state).toBe("fail");
    expect(r.resultUrls).toEqual([]);
    expect(r.failCode).toBe("400");
    expect(r.failMsg).toBe("Sensitive words detected");
  });

  it("state tidak dikenal → waiting", () => {
    expect(parseRecord({ state: "weird" }).state).toBe("waiting");
    expect(parseRecord(null).state).toBe("waiting");
  });
});

describe("retryable", () => {
  it("rate limit dan server error diulang, auth dan validasi tidak", () => {
    expect(retryable(new KieError(429, ""))).toBe(true);
    expect(retryable(new KieError(500, ""))).toBe(true);
    expect(retryable(new KieError(0, ""))).toBe(true);
    expect(retryable(new KieError(401, ""))).toBe(false);
    expect(retryable(new KieError(402, ""))).toBe(false);
    expect(retryable(new KieError(422, ""))).toBe(false);
  });
});
