import crypto from 'crypto';

/**
 * Cloudinary signed-upload helpers (no SDK dependency).
 * The API secret is read only from the server env
 * (CLOUDINARY_API_SECRET) and never leaves the backend: the browser
 * receives a short-lived signature for a direct-to-Cloudinary upload.
 */
export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export const PROFILE_UPLOAD_FOLDER = 'mydash-profile';

export const getCloudinaryConfig = (): CloudinaryConfig | null => {
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!apiKey || !apiSecret) return null;
  return {
    // Cloud name is not a secret; env overrides the project default.
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || 'my-dash',
    apiKey,
    apiSecret,
  };
};

const signParams = (params: Record<string, string>, secret: string) => {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(toSign + secret).digest('hex');
};

export interface SignedUploadParams {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  signature: string;
}

export const createProfileUploadSignature = (
  config: CloudinaryConfig,
): SignedUploadParams => {
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = PROFILE_UPLOAD_FOLDER;
  const signature = signParams({ folder, timestamp: String(timestamp) }, config.apiSecret);
  return { cloudName: config.cloudName, apiKey: config.apiKey, timestamp, folder, signature };
};

/** Derive a Cloudinary public_id from a delivered image URL, if shaped so. */
export const derivePublicIdFromUrl = (url: string): string | null => {
  const match = url.match(/\/image\/upload\/(?:v\d+\/)?(.+?)(?:\.[a-zA-Z0-9]+)?$/);
  return match ? decodeURIComponent(match[1]) : null;
};

/** Best-effort delete of a replaced profile image. Never throws. */
export const destroyCloudinaryImage = async (
  config: CloudinaryConfig,
  publicId: string,
): Promise<void> => {
  try {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signParams(
      { public_id: publicId, timestamp: String(timestamp) },
      config.apiSecret,
    );
    const body = new URLSearchParams({
      public_id: publicId,
      api_key: config.apiKey,
      timestamp: String(timestamp),
      signature,
    });
    await fetch(
      `https://api.cloudinary.com/v1_1/${config.cloudName}/image/destroy`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        signal: AbortSignal.timeout(5000),
      },
    );
  } catch (error) {
    console.error('Failed to delete replaced Cloudinary image:', error);
  }
};
