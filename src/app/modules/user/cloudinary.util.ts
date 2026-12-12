import { v2 as cloudinary } from 'cloudinary';
import { UploadApiResponse } from 'cloudinary';

/**
 * Cloudinary configuration via the official SDK.
 * Preferred: a single `CLOUDINARY_URL` env var
 * (cloudinary://<api_key>:<api_secret>@<cloud_name>) — the SDK reads it
 * automatically when `secure: true` is set. Falls back to separate
 * CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET vars.
 * Credentials live only on the server and are never logged or returned.
 */
export const PROFILE_UPLOAD_FOLDER = 'mydash-profile';

/**
 * Preset avatar images users may pick instead of uploading a photo.
 * Stored verbatim in User.profileImage; selecting one never triggers an
 * upload and never deletes a previously uploaded Cloudinary image.
 */
export const PRESET_AVATAR_URLS = [
  'https://res.cloudinary.com/dvwmhlyd6/image/upload/v1797102145/pp2_iuxfof.jpg',
  'https://res.cloudinary.com/dvwmhlyd6/image/upload/v1797102145/pp4_raeltr.jpg',
  'https://res.cloudinary.com/dvwmhlyd6/image/upload/v1797102145/pp1_eszlw7.jpg',
  'https://res.cloudinary.com/dvwmhlyd6/image/upload/v1797102145/pp5_ntfn5t.jpg',
  'https://res.cloudinary.com/dvwmhlyd6/image/upload/v1797102145/pp3_z7qnma.jpg',
] as const;

export const isPresetAvatarUrl = (url: string): boolean =>
  (PRESET_AVATAR_URLS as readonly string[]).includes(url);
export const MAX_PROFILE_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
];

let configured: boolean | null = null;

export const isCloudinaryConfigured = (): boolean => {
  if (configured !== null) return configured;
  try {
    if (process.env.CLOUDINARY_URL) {
      // SDK parses CLOUDINARY_URL from the environment itself.
      cloudinary.config({ secure: true });
    } else if (
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
    ) {
      cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME || 'my-dash',
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
        secure: true,
      });
    } else {
      configured = false;
      return configured;
    }
    const cfg = cloudinary.config();
    configured = Boolean(cfg.cloud_name && cfg.api_key && cfg.api_secret);
  } catch {
    configured = false;
  }
  return configured;
};

export const getCloudinaryCloudName = (): string | null =>
  isCloudinaryConfigured() ? cloudinary.config().cloud_name ?? null : null;

/** Sniff the real image type from magic bytes (client mimetype is untrusted). */
export const detectImageType = (
  buffer: Buffer,
): 'jpeg' | 'png' | 'webp' | null => {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)
    return 'jpeg';
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  )
    return 'png';
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  )
    return 'webp';
  return null;
};

export const uploadProfileImageBuffer = (
  buffer: Buffer,
): Promise<UploadApiResponse> =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: PROFILE_UPLOAD_FOLDER, resource_type: 'image' },
      (error, result) => {
        if (error || !result) {
          reject(error ?? new Error('Cloudinary upload failed'));
          return;
        }
        resolve(result);
      },
    );
    stream.end(buffer);
  });

/** Best-effort delete of a replaced profile image. Never throws. */
export const destroyProfileImage = async (publicId: string): Promise<void> => {
  if (!isCloudinaryConfigured()) return;
  try {
    await cloudinary.uploader.destroy(publicId);
  } catch (error) {
    console.error('Failed to delete replaced Cloudinary image');
  }
};

/** Derive a Cloudinary public_id from a delivered image URL, if shaped so. */
export const derivePublicIdFromUrl = (url: string): string | null => {
  const match = url.match(/\/image\/upload\/(?:v\d+\/)?(.+?)(?:\.[a-zA-Z0-9]+)?$/);
  return match ? decodeURIComponent(match[1]) : null;
};
