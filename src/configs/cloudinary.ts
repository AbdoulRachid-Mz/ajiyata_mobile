// Only EXPO_PUBLIC_ variables reach the app bundle. The Cloudinary API key and
// secret must never be referenced here: uploads use an unsigned preset.
export const CLOUDINARY_CONFIG = {
  cloudName: process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME || "",
  uploadPreset: process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET || "",
};

export const isCloudinaryConfigured = () =>
  !!CLOUDINARY_CONFIG.cloudName && !!CLOUDINARY_CONFIG.uploadPreset;

export const getCloudinaryUploadUrl = () => {
  return `https://api.cloudinary.com/v1_1/${CLOUDINARY_CONFIG.cloudName}/image/upload`;
};

export const getCloudinaryImageUrl = (
  publicId: string,
  options?: {
    width?: number;
    height?: number;
    quality?: number;
    format?: string;
  }
) => {
  const { width, height, quality = 80, format = "auto" } = options || {};
  let url = `https://res.cloudinary.com/${CLOUDINARY_CONFIG.cloudName}/image/upload`;

  const transformations: string[] = [];
  if (width) transformations.push(`w_${width}`);
  if (height) transformations.push(`h_${height}`);
  if (quality) transformations.push(`q_${quality}`);
  if (format) transformations.push(`f_${format}`);

  if (transformations.length > 0) {
    url += `/${transformations.join(",")}`;
  }

  url += `/${publicId}`;
  return url;
};
