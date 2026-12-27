import { db } from "@/db";
import { attachments } from "@/db/schema";
import type { NewAttachment, Attachment } from "@/types";
import { eq } from "drizzle-orm";
import { enqueueSyncEvent } from "@/features/sync/enqueue";
import { syncTouch } from "@/features/sync/touch";
import { isRecordInAccount } from "@/features/accounts/account-scope";
import { persistAttachmentFile } from "./local-file";
import { generateUUID } from "@/utils/uuid";

export const attachmentRepository = {
  async create(newAttachment: NewAttachment): Promise<Attachment> {
    const id = newAttachment.id || generateUUID();
    const localUri = await persistAttachmentFile(newAttachment.localUri, id);
    const results = await db
      .insert(attachments)
      .values({ ...newAttachment, id, localUri } as any)
      .returning();
    const created = results[0] as Attachment;
    await enqueueSyncEvent("attachments", created.id, "create", created as any);
    return created;
  },

  async getAllForTransaction(transactionId: string): Promise<Attachment[]> {
    return (await db
      .select()
      .from(attachments)
      .where(eq(attachments.transactionId, transactionId))) as Attachment[];
  },

  async getById(attachmentId: string): Promise<Attachment | null> {
    const [attachment] = (await db
      .select()
      .from(attachments)
      .where(eq(attachments.id, attachmentId))) as Attachment[];
    return attachment || null;
  },

  async delete(attachmentId: string, scopeAccountId?: string): Promise<void> {
    const existing = await this.getById(attachmentId);
    if (scopeAccountId && existing && !isRecordInAccount(existing.accountId, scopeAccountId)) {
      throw new Error("ATTACHMENT_ACCOUNT_MISMATCH");
    }
    await db.delete(attachments).where(eq(attachments.id, attachmentId));
    await enqueueSyncEvent("attachments", attachmentId, "delete", {
      ...(existing ? (existing as any) : { id: attachmentId }),
      deletedAt: new Date().toISOString(),
    });
  },

  async deleteForTransaction(transactionId: string): Promise<void> {
    const existing = await this.getAllForTransaction(transactionId);
    await db.delete(attachments).where(eq(attachments.transactionId, transactionId));
    for (const attachment of existing) {
      await enqueueSyncEvent("attachments", attachment.id, "delete", {
        ...(attachment as any),
        deletedAt: new Date().toISOString(),
      });
    }
  },

  async update(
    attachmentId: string,
    data: Partial<Attachment>,
    scopeAccountId?: string
  ): Promise<Attachment> {
    if (scopeAccountId || data.accountId) {
      const existing = await this.getById(attachmentId);
      const expected = scopeAccountId ?? data.accountId;
      if (existing && expected && !isRecordInAccount(existing.accountId, expected)) {
        throw new Error("ATTACHMENT_ACCOUNT_MISMATCH");
      }
    }
    const [updated] = await db
      .update(attachments)
      .set({ ...data, ...syncTouch(attachments) } as any)
      .where(eq(attachments.id, attachmentId))
      .returning();
    const result = updated as Attachment;
    if (result) {
      await enqueueSyncEvent("attachments", result.id, "update", result as any);
    }
    return result;
  },
};
