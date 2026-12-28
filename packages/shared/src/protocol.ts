export const SYSTEM_ROOM = "system";

export const MSG = {
  /** Client -> server. Payload: destination id. */
  setCourse: "setCourse",
  /** Client -> server request. Replies with the server time in epoch ms. */
  time: "time",
} as const;

/** Sent when the same pilot connects from another tab or device. The client must not retry. */
export const CLOSE_REPLACED = 4100;

export interface JoinOptions {
  /** Secret that identifies the pilot. Never shared with other clients. */
  token: string;
}

const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

export function isToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}
