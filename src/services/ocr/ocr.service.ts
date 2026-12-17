// src/services/ocr/ocr.service.ts
// Thin orchestration over the ML Kit provider; all text parsing lives in the
// pure, unit-tested receipt-parser (structured dictionaries, Phase 8).

import { OCRProvider, OCRProgress } from "./providers/ocr-provider.interface";
import { mlKitProvider } from "./providers/mlkit.provider";
import { OCRTextNormalizer } from "./providers/ocr-text-normalizer";
import { parseReceiptText as parseReceipt } from "./providers/receipt-parser";

export interface ExtractedReceiptData {
  title?: string;
  amount?: number;
  suggestedAmounts?: number[];
  date?: string;
  category?: string;
  categoryKey?: string;
  merchant?: string;
  currency?: string;
  taxAmount?: number;
  subtotal?: number;
  paidAmount?: number;
  changeAmount?: number;
  fieldConfidences?: {
    amount: number;
    merchant: number;
    date: number;
    category: number;
    currency: number;
  };
  confidence: number;
  rawText?: string;
}

export class OCRService {
  private static instance: OCRService;
  private provider: OCRProvider;
  private isInitialized = false;

  private constructor(provider?: OCRProvider) {
    this.provider = provider || mlKitProvider;
  }

  static getInstance(provider?: OCRProvider): OCRService {
    if (!OCRService.instance) {
      OCRService.instance = new OCRService(provider);
    }
    return OCRService.instance;
  }

  async initialize(): Promise<void> {
    if (this.isInitialized) return;
    try {
      await this.provider.initialize();
      this.isInitialized = true;
    } catch (error) {
      console.error("OCR init error:", error);
      throw error;
    }
  }

  async extractReceiptData(
    imageUri: string,
    onProgress?: (progress: OCRProgress) => void
  ): Promise<ExtractedReceiptData> {
    try {
      if (!this.isInitialized) {
        await this.initialize();
      }
      onProgress?.({ status: "loading", message: "Reconnaissance du texte..." });

      const result = await this.provider.recognize(imageUri, onProgress);
      if (!result.text || result.text.trim().length === 0) {
        return { confidence: 0, rawText: "", suggestedAmounts: [] };
      }

      const { text: normalizedText } = OCRTextNormalizer.normalize(result.text);
      const parsed = parseReceipt(normalizedText);

      // Blend ML Kit confidence with the parser's per-field average.
      const finalConfidence = Math.min(result.confidence * 0.5 + parsed.confidence * 0.5, 1);

      return {
        title: parsed.title,
        amount: parsed.amount,
        suggestedAmounts: parsed.suggestedAmounts,
        date: parsed.date,
        category: parsed.category,
        categoryKey: parsed.categoryKey,
        merchant: parsed.merchant,
        currency: parsed.currency,
        taxAmount: parsed.taxAmount,
        subtotal: parsed.subtotal,
        paidAmount: parsed.paidAmount,
        changeAmount: parsed.changeAmount,
        fieldConfidences: parsed.fieldConfidences,
        confidence: finalConfidence,
        rawText: normalizedText,
      };
    } catch (error) {
      console.error("OCR extraction error:", error);
      onProgress?.({ status: "error", message: "Erreur lors de l'analyse" });
      return { confidence: 0, suggestedAmounts: [] };
    }
  }

  /** Pure delegation (kept for existing callers/tests). */
  parseReceiptText(text: string): Omit<ExtractedReceiptData, "rawText"> {
    const parsed = parseReceipt(text);
    return {
      title: parsed.title,
      amount: parsed.amount,
      suggestedAmounts: parsed.suggestedAmounts,
      date: parsed.date,
      category: parsed.category,
      categoryKey: parsed.categoryKey,
      merchant: parsed.merchant,
      currency: parsed.currency,
      taxAmount: parsed.taxAmount,
      subtotal: parsed.subtotal,
      paidAmount: parsed.paidAmount,
      changeAmount: parsed.changeAmount,
      confidence: parsed.confidence,
      fieldConfidences: parsed.fieldConfidences,
    };
  }

  async isAvailable(): Promise<boolean> {
    try {
      await this.initialize();
      return await this.provider.isAvailable();
    } catch {
      return false;
    }
  }

  cleanup(): void {
    this.provider.cleanup();
    this.isInitialized = false;
  }
}

export const ocrService = OCRService.getInstance();
