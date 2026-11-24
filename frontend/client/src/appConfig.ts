import { requestSignal } from "./lib/requestSignal";

const defaultRequestTimeoutMs = 180_000;
const maxTimerMs = 2_147_483_647;

function validTimeout(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= maxTimerMs;
}

function parseApiBaseUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  const url = value.trim();
  if (/[\\?#\s]/.test(url)) return;
  if (url === "" || (url.startsWith("/") && !url.startsWith("//"))) return url.replace(/\/+$/, "");

  try {
    const parsed = new URL(url);
    if ((parsed.protocol === "https:" || parsed.protocol === "http:") && !parsed.username && !parsed.password) {
      return parsed.href.replace(/\/+$/, "");
    }
  } catch {
    // Invalid URL. Keep the build default.
  }
}

const buildTimeout = Number(import.meta.env.VITE_REQUEST_TIMEOUT_MS);
const defaults = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "") ?? "",
  requestTimeoutMs: validTimeout(buildTimeout) ? buildTimeout : defaultRequestTimeoutMs,
};
let appConfig: Readonly<typeof defaults> = defaults;

export function getAppConfig() {
  return appConfig;
}

export async function loadAppConfig() {
  const deadline = requestSignal(5_000);
  try {
    const response = await fetch("/app.config.json", { cache: "no-store", redirect: "error", signal: deadline.signal });
    if (response.status === 404) return;
    if (!response.ok) throw new Error("Frontend configuration request failed.");

    const value: unknown = await response.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected a JSON object.");
    const settings = value as Record<string, unknown>;
    appConfig = {
      apiBaseUrl: parseApiBaseUrl(settings.apiBaseUrl) ?? defaults.apiBaseUrl,
      requestTimeoutMs: validTimeout(settings.requestTimeoutMs) ? settings.requestTimeoutMs : defaults.requestTimeoutMs,
    };
  } catch {
    console.warn("Could not load app.config.json. Using frontend defaults.");
  } finally {
    deadline.dispose();
  }
}
