import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";

/**
 * Moves a picked or captured image out of the cache, which the OS may empty at
 * any time, into the app's documents. Returns the original uri on failure.
 */
export async function persistAttachmentFile(uri: string, id: string): Promise<string> {
  if (Platform.OS === "web" || !uri.startsWith("file://")) return uri;
  try {
    const directory = new Directory(Paths.document, "attachments");
    if (uri.startsWith(directory.uri)) return uri;
    if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
    const source = new File(uri);
    const target = new File(directory, `${id}${source.extension || ".jpg"}`);
    if (!target.exists) await source.copy(target);
    return target.uri;
  } catch (error) {
    console.warn("Attachment kept in cache:", error);
    return uri;
  }
}
