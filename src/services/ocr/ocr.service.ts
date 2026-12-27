// Orchestrates text recognition; all parsing lives in the pure receipt-parser.

import type { OCRStage } from "./providers/ocr-provider.interface";
import { mlKitProvider } from "./providers/mlkit.provider";
import { normalizeOcrText } from "./providers/ocr-text-normalizer";
import { parseReceiptText, type ParsedReceipt } from "./providers/receipt-parser";

export type ExtractedReceiptData = ParsedReceipt;

/** Resolves to null when the image holds no readable text; throws if recognition fails. */
export async function extractReceiptData(
  imageUri: string,
  onStage?: (stage: OCRStage) => void
): Promise<ExtractedReceiptData | null> {
  const lines = await mlKitProvider.recognize(imageUri, onStage);
  const text = normalizeOcrText(lines.join("\n"));
  return text ? parseReceiptText(text) : null;
}
