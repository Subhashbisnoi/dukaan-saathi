const trim = (s: string) => s.replace(/\/+$/, "");

export const API_BASE = trim(import.meta.env.VITE_API_BASE || "http://localhost:8000");
export const WS_BASE = trim(
  import.meta.env.VITE_WS_BASE || API_BASE.replace(/^http/, "ws"),
);
export const ADMIN_TOKEN = import.meta.env.VITE_ADMIN_TOKEN || "dev-admin";

/** Make a server-relative URL (e.g. "/v1/tts/abc.mp3") absolute against the API base. */
export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE}${path.startsWith("/") ? "" : "/"}${path}`;
}
