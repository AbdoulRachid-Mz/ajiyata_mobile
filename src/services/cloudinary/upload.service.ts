import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import {
  CLOUDINARY_CONFIG,
  getCloudinaryUploadUrl,
  isCloudinaryConfigured,
} from "@/configs/cloudinary";

interface UploadResult {
  publicId: string;
  url: string;
  secureUrl: string;
  format: string;
  width: number;
  height: number;
  bytes: number;
}

interface UploadOptions {
  onProgress?: (progress: number) => void;
  quality?: number;
  maxWidth?: number;
  maxHeight?: number;
}

export class CloudinaryUploadService {
  private static instance: CloudinaryUploadService;

  private constructor() {}

  static getInstance(): CloudinaryUploadService {
    if (!CloudinaryUploadService.instance) {
      CloudinaryUploadService.instance = new CloudinaryUploadService();
    }
    return CloudinaryUploadService.instance;
  }

  /**
   * Upload une image depuis l'URI locale vers Cloudinary
   */
  async uploadImage(uri: string, options: UploadOptions = {}): Promise<UploadResult> {
    if (!isCloudinaryConfigured()) {
      throw new Error("CLOUDINARY_NOT_CONFIGURED");
    }
    try {
      // Optimiser l'image avant upload
      const optimizedUri = await this.optimizeImage(uri, options);

      // Lire le fichier en base64
      const base64 = await new File(optimizedUri).base64();

      // Préparer le formulaire
      const formData = new FormData();
      formData.append("file", `data:image/jpeg;base64,${base64}`);
      formData.append("upload_preset", CLOUDINARY_CONFIG.uploadPreset);
      formData.append("folder", "ajiya-ta/attachments");

      // Upload vers Cloudinary
      const response = await fetch(getCloudinaryUploadUrl(), {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        throw new Error(`Upload failed: ${response.statusText}`);
      }

      const data = await response.json();

      return {
        publicId: data.public_id,
        url: data.url,
        secureUrl: data.secure_url,
        format: data.format,
        width: data.width,
        height: data.height,
        bytes: data.bytes,
      };
    } catch (error) {
      console.error("Erreur lors de l'upload:", error);
      throw error;
    }
  }

  /**
   * Optimiser l'image avant upload
   */
  private async optimizeImage(uri: string, options: UploadOptions): Promise<string> {
    const { quality = 80, maxWidth = 1600, maxHeight = 2400 } = options;

    try {
      const context = ImageManipulator.manipulate(uri);
      let image = await context.renderAsync();
      // Shrink only, along the longest side: forcing both dimensions would
      // distort the picture (receipts are much taller than wide).
      const scale = Math.min(1, maxWidth / image.width, maxHeight / image.height);
      if (scale < 1) {
        context.resize({ width: Math.round(image.width * scale) });
        image = await context.renderAsync();
      }
      const result = await image.saveAsync({
        compress: quality / 100,
        format: SaveFormat.JPEG,
      });

      return result.uri;
    } catch (error) {
      console.warn("Erreur lors de l'optimisation, utilisation de l'original:", error);
      return uri;
    }
  }

  /**
   * Supprimer une image de Cloudinary
   */
  async deleteImage(publicId: string): Promise<boolean> {
    try {
      // Note: La suppression nécessite une clé API, à implémenter avec une fonction Cloud
      // Pour l'instant, on simule la suppression locale
      return true;
    } catch (error) {
      console.error("Erreur lors de la suppression:", error);
      return false;
    }
  }
}
