import { describe, expect, test } from "bun:test";
import { formatReset, parseCredits } from "../lib/credits";

describe("parseCredits", () => {
  test("parses a complete backend payload", () => {
    const out = parseCredits({
      checked_at: "2026-12-13T07:00:00Z",
      sarvam: {
        status: "ok",
        http_status: 200,
        key_fingerprint: "...9abc",
        note: "Check dashboard",
        dashboard_url: "https://dashboard.sarvam.ai",
        usage: { tts_calls: 12, tts_chars: 940, stt_calls: 5, stt_seconds: 18.4, last_ok_at: "2026-12-13T06:59:00Z", last_error: null },
        error: null,
      },
      container_quota: { used_today: 42, daily_limit: 400, remaining_today: 358, resets_in_seconds: 5400 },
    });
    expect(out).not.toBeNull();
    expect(out!.sarvam.status).toBe("ok");
    expect(out!.sarvam.keyFingerprint).toBe("...9abc");
    expect(out!.sarvam.usage.ttsChars).toBe(940);
    expect(out!.containerQuota.remainingToday).toBe(358);
  });

  test("parses exhausted Sarvam state with error details", () => {
    const out = parseCredits({
      checked_at: "2026-12-13T07:00:00Z",
      sarvam: { status: "exhausted", http_status: 402, key_fingerprint: "...1234", error: "No credits available." },
      container_quota: { used_today: 1, daily_limit: 400, remaining_today: 399, resets_in_seconds: 120 },
    });
    expect(out!.sarvam.status).toBe("exhausted");
    expect(out!.sarvam.httpStatus).toBe(402);
  });

  test("rejects non-https dashboard URLs and falls back to Sarvam dashboard", () => {
    const out = parseCredits({
      checked_at: "2026-12-13T07:00:00Z",
      sarvam: { status: "ok", dashboard_url: "javascript:alert(1)" },
      container_quota: { used_today: 0, daily_limit: 400, remaining_today: 400, resets_in_seconds: 60 },
    });
    expect(out!.sarvam.dashboardUrl).toBe("https://dashboard.sarvam.ai");
  });

  test("rejects malformed or partial payloads cleanly", () => {
    expect(parseCredits(null)).toBeNull();
    expect(parseCredits({})).toBeNull();
    expect(parseCredits({ sarvam: { status: "ok" }, container_quota: {} })).toBeNull();
    expect(parseCredits({ sarvam: { status: "bogus" }, container_quota: { used_today: 0, daily_limit: 400, remaining_today: 400, resets_in_seconds: 60 } })).toBeNull();
  });
});

describe("formatReset", () => {
  test("formats reset timers cleanly", () => {
    expect(formatReset(5400)).toBe("1h 30m");
    expect(formatReset(180)).toBe("3m");
    expect(formatReset(-10)).toBe("0m");
  });
});
