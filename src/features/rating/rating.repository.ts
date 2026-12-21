// Rating persistence (local AsyncStorage) + best-effort secure cloud sync.
// Offline submissions stay pending and are flushed when a cloud user is
// signed in. Local users keep their feedback locally without any cloud call.

import { Storage } from "@/lib/storage";
import { generateUUID } from "@/utils/uuid";
import { getInstalledAppInfo } from "@/features/app-management/app-info";
import {
  RATING_STORAGE_KEY,
  buildFeedbackEntry,
  createInitialRatingState,
  markFeedbackSynced,
  markNativeReviewRequested,
  markPromptDismissed,
  markPromptShown,
  normalizeRatingState,
  pendingFeedback,
  recordPositiveAction,
  recordSessionCompleted,
  submitRatingFeedback,
  type RatingFeedbackEntry,
  type RatingPromptContext,
  type RatingState,
} from "./rating-core";

async function readState(): Promise<RatingState> {
  try {
    const raw = await Storage.getItem<unknown>(RATING_STORAGE_KEY);
    return normalizeRatingState(raw);
  } catch {
    return createInitialRatingState();
  }
}

async function writeState(state: RatingState): Promise<RatingState> {
  await Storage.setItem(RATING_STORAGE_KEY, state);
  return state;
}

export const ratingRepository = {
  async getState(): Promise<RatingState> {
    return readState();
  },

  async incrementSession(): Promise<RatingState> {
    return writeState(recordSessionCompleted(await readState()));
  },

  async incrementPositiveAction(): Promise<RatingState> {
    return writeState(recordPositiveAction(await readState()));
  },

  async markPromptShown(context: RatingPromptContext): Promise<RatingState> {
    return writeState(markPromptShown(await readState(), context));
  },

  async dismissPrompt(): Promise<RatingState> {
    return writeState(markPromptDismissed(await readState()));
  },

  async markNativeReview(): Promise<RatingState> {
    return writeState(markNativeReviewRequested(await readState()));
  },

  async submit(input: {
    stars: number;
    comment?: string;
    context: RatingPromptContext;
  }): Promise<{ state: RatingState; entry: RatingFeedbackEntry }> {
    const state = await readState();
    const info = getInstalledAppInfo();
    const entry = buildFeedbackEntry({
      id: generateUUID(),
      stars: input.stars,
      comment: input.comment,
      context: input.context,
      appVersion: info.version,
      platform: info.platform,
    });
    const next = await writeState(submitRatingFeedback(state, entry));
    return { state: next, entry };
  },

  async markSynced(ids: string[]): Promise<RatingState> {
    return writeState(markFeedbackSynced(await readState(), ids));
  },
};

/**
 * Flushes pending feedback to the owner-scoped Firestore document
 * `users_feedback/{feedbackId}`. Rules allow only signed-in owners to write
 * their own immutable feedback. Never throws (offline-safe).
 */
export async function syncPendingRatingFeedback(
  uid: string | null | undefined
): Promise<{ uploaded: number; pending: number }> {
  if (!uid || uid === "local") {
    const state = await readState();
    return { uploaded: 0, pending: pendingFeedback(state).length };
  }
  const state = await readState();
  const pending = pendingFeedback(state);
  if (pending.length === 0) return { uploaded: 0, pending: 0 };
  try {
    const { firestore } = await import("@/configs/firebase/config");
    const { doc, setDoc, serverTimestamp } = await import("firebase/firestore");
    const uploadedIds: string[] = [];
    for (const entry of pending) {
      await setDoc(
        doc(firestore, "users_feedback", entry.id),
        {
          ...entry,
          ownerUid: uid,
          synced: true,
          uploadedAt: serverTimestamp(),
        },
        { merge: true }
      );
      uploadedIds.push(entry.id);
    }
    const next = await ratingRepository.markSynced(uploadedIds);
    return { uploaded: uploadedIds.length, pending: pendingFeedback(next).length };
  } catch (error) {
    console.warn("Rating feedback cloud sync skipped (offline or error):", error);
    return { uploaded: 0, pending: pending.length };
  }
}
