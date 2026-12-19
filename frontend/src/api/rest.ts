import { ADMIN_TOKEN, apiUrl } from "./config";
import type {
  ConsentEvent,
  Dashboard,
  EvalReport,
  Forecast,
  KfsDocument,
  Loan,
  MerchantSummary,
  OfferSet,
} from "./types";

export class ApiError extends Error {
  status: number;
  code: string;
  body: unknown;
  constructor(status: number, code: string, message: string, body: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.body = body;
  }

  /**
   * Missing consent steps for a 409 CONSENT_INCOMPLETE. API.md only says the
   * error "lists missing steps", so accept several plausible shapes.
   */
  get missingSteps(): string[] {
    const b = this.body as Record<string, unknown> | null;
    const err = (b?.error ?? {}) as Record<string, unknown>;
    const details = (err.details ?? {}) as Record<string, unknown>;
    const candidates = [err.missing, details.missing, b?.missing, err.missing_steps, details.missing_steps];
    for (const c of candidates) {
      if (Array.isArray(c)) return c.map(String);
    }
    // Fallback: pull known step names out of the message text.
    const known = ["KFS_ACK", "CONSENT_GIVEN", "CONFIRM_TAP", "OTP"];
    return known.filter((k) => this.message.includes(k));
  }
}

async function req<T>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      method,
      headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new ApiError(0, "NETWORK", "Server se sampark nahi ho paaya (network error)", null);
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? `HTTP_${res.status}`, err?.message ?? res.statusText ?? "Request failed", data);
  }
  return data as T;
}

const admin = { "X-Admin-Token": ADMIN_TOKEN };

export const api = {
  merchants: () => req<MerchantSummary[]>("GET", "/v1/merchants"),
  dashboard: (id: string) => req<Dashboard>("GET", `/v1/merchants/${id}/dashboard`),
  forecast: (id: string) => req<Forecast>("GET", `/v1/merchants/${id}/forecast`),
  offers: (id: string, session_id: string | null) => req<OfferSet>("POST", `/v1/merchants/${id}/offers`, { session_id }),
  kfs: (offerId: string, lang: "hi" | "en" = "hi") => req<KfsDocument>("GET", `/v1/offers/${offerId}/kfs?lang=${lang}`),
  otp: (offerId: string, session_id: string | null) =>
    req<{ otp_ref: string; demo_otp: string }>("POST", `/v1/offers/${offerId}/otp`, { session_id }),
  accept: (offerId: string, session_id: string | null, otp: string, idempotency_key: string) =>
    req<Loan>("POST", `/v1/offers/${offerId}/accept`, { session_id, otp, idempotency_key }),
  cancel: (loanId: string, session_id: string | null) => req<Loan>("POST", `/v1/loans/${loanId}/cancel`, { session_id }),
  ledger: (id: string) => req<{ events: ConsentEvent[]; chain_valid: boolean }>("GET", `/v1/merchants/${id}/ledger`),
  nightly: (merchant_ids?: string[]) =>
    req<{ alerts: number; flags: number }>("POST", "/v1/admin/nightly", merchant_ids ? { merchant_ids } : {}, admin),
  reset: () => req<{ ok: boolean }>("POST", "/v1/admin/reset", {}, admin),
  evals: () => req<EvalReport>("GET", "/v1/evals/latest"),
  /** Raw image bytes; the server reads, masks and discards the image. */
  uploadDoc: async (sessionId: string, kind: string, blob: Blob) => {
    let res: Response;
    try {
      res = await fetch(apiUrl(`/v1/sessions/${sessionId}/documents/${kind}`), {
        method: "POST",
        headers: { "Content-Type": blob.type || "image/jpeg" },
        body: blob,
      });
    } catch {
      throw new ApiError(0, "NETWORK", "Server se sampark nahi ho paaya (network error)", null);
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const err = (data as { error?: { code?: string; message?: string } } | null)?.error;
      throw new ApiError(res.status, err?.code ?? `HTTP_${res.status}`, err?.message ?? "Upload failed", data);
    }
    return data as { kind: string; ocr_masked?: string; step_done: boolean; missing: string[]; image_stored: boolean };
  },
};

export function uuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}
