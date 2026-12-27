import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import type { OCRProvider } from "./ocr-provider.interface";
import { buildReceiptLines } from "./receipt-layout";

/** Enough for small print; larger photos only slow the recognition down. */
const MAX_IMAGE_SIDE = 2000;

async function prepareImage(uri: string): Promise<string> {
  try {
    const original = await ImageManipulator.manipulate(uri).renderAsync();
    const { width, height } = original;
    const image =
      Math.max(width, height) > MAX_IMAGE_SIDE
        ? await ImageManipulator.manipulate(original)
            .resize(width >= height ? { width: MAX_IMAGE_SIDE } : { height: MAX_IMAGE_SIDE })
            .renderAsync()
        : original;
    return (await image.saveAsync({ compress: 0.9, format: SaveFormat.JPEG })).uri;
  } catch {
    return uri;
  }
}

export const mlKitProvider: OCRProvider = {
  async recognize(imageUri, onStage) {
    onStage?.("preparing");
    const uri = await prepareImage(imageUri);
    onStage?.("recognizing");
    // Loaded on demand: the native module is missing from Expo Go and the web.
    const { recognizeText } = await import("@infinitered/react-native-mlkit-text-recognition");
    const { blocks } = await recognizeText(uri);
    return buildReceiptLines(blocks.flatMap((block) => block.lines));
  },
};
