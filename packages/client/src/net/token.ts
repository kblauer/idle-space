import { isToken } from "@idle/shared";

const KEY = "idle-space.token";

/** The pilot's secret. Losing it means losing the pilot until real accounts exist. */
export function pilotToken(): string {
  const stored = localStorage.getItem(KEY);
  if (isToken(stored)) return stored;
  // Not crypto.randomUUID: it is missing on plain http, as when testing on a phone over LAN.
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  localStorage.setItem(KEY, token);
  return token;
}
