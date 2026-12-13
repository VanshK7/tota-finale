export type SarvamStatus = "ok" | "exhausted" | "error" | "unknown";

export type SarvamUsage = {
  ttsCalls: number;
  ttsChars: number;
  sttCalls: number;
  sttSeconds: number;
  lastOkAt: string | null;
  lastError: string | null;
};

export type CreditsReport = {
  checkedAt: string;
  sarvam: {
    status: SarvamStatus;
    httpStatus: number | null;
    keyFingerprint: string;
    note: string;
    dashboardUrl: string;
    usage: SarvamUsage;
    error: string | null;
  };
  containerQuota: {
    usedToday: number;
    dailyLimit: number;
    remainingToday: number;
    resetsInSeconds: number;
  };
};

const DEFAULT_DASHBOARD = "https://dashboard.sarvam.ai";
const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function safeHttpsUrl(raw: unknown): string {
  const s = str(raw);
  if (!s) return DEFAULT_DASHBOARD;
  try {
    const u = new URL(s);
    return u.protocol === "https:" ? u.toString() : DEFAULT_DASHBOARD;
  } catch {
    return DEFAULT_DASHBOARD;
  }
}

export function parseCredits(raw: unknown): CreditsReport | null {
  if (!isRec(raw) || !isRec(raw.sarvam) || !isRec(raw.container_quota)) return null;
  const s = raw.sarvam;
  const q = raw.container_quota;
  const statusRaw = str(s.status);
  if (statusRaw !== "ok" && statusRaw !== "exhausted" && statusRaw !== "error" && statusRaw !== "unknown") return null;
  const usedToday = num(q.used_today);
  const dailyLimit = num(q.daily_limit);
  const remainingToday = num(q.remaining_today);
  const resetsInSeconds = num(q.resets_in_seconds);
  if (usedToday === null || dailyLimit === null || remainingToday === null || resetsInSeconds === null) return null;
  const u = isRec(s.usage) ? s.usage : {};
  return {
    checkedAt: str(raw.checked_at) ?? "",
    sarvam: {
      status: statusRaw,
      httpStatus: num(s.http_status),
      keyFingerprint: str(s.key_fingerprint) ?? "unknown",
      note: str(s.note) ?? "Sarvam does not provide a public credit-balance API.",
      dashboardUrl: safeHttpsUrl(s.dashboard_url),
      usage: {
        ttsCalls: num(u.tts_calls) ?? 0,
        ttsChars: num(u.tts_chars) ?? 0,
        sttCalls: num(u.stt_calls) ?? 0,
        sttSeconds: num(u.stt_seconds) ?? 0,
        lastOkAt: str(u.last_ok_at),
        lastError: str(u.last_error),
      },
      error: str(s.error),
    },
    containerQuota: { usedToday, dailyLimit, remainingToday, resetsInSeconds },
  };
}

export function formatReset(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}
