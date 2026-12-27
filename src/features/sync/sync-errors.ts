/** Error thrown when a cloud call does not answer in time. */
export class SyncTimeoutError extends Error {
  readonly code = "sync/timeout";
  constructor(label: string, ms: number) {
    super(`${label} timed out after ${ms}ms`);
    this.name = "SyncTimeoutError";
  }
}

const TRANSIENT_CODES = new Set([
  "sync/timeout",
  "unavailable",
  "deadline-exceeded",
  "cancelled",
  "aborted",
  "resource-exhausted",
  "network-request-failed",
]);

export function getSyncErrorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code !== "string") return "";
  return code.startsWith("sync/") ? code : (code.split("/").pop() ?? "");
}

/**
 * True when the cloud could not be reached (as opposed to refusing the write).
 * Such failures say nothing about the entry itself, so they must never count
 * towards its dead-letter limit.
 */
export function isTransientSyncError(error: unknown): boolean {
  return TRANSIENT_CODES.has(getSyncErrorCode(error));
}

/**
 * Bounds a cloud call. The Firestore SDK keeps writes pending forever while
 * offline: without a deadline one lost connection freezes the whole sync.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SyncTimeoutError(label, ms)), ms);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}
