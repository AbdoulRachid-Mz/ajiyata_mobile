export type OCRStage = "preparing" | "recognizing";

export interface OCRProvider {
  /** Returns the printed lines, top to bottom. */
  recognize(imageUri: string, onStage?: (stage: OCRStage) => void): Promise<string[]>;
}
