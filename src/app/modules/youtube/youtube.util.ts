import {
  MAX_CHANNEL_NAME_LENGTH,
  MAX_VIDEO_TITLE_LENGTH,
} from './youtube.interface';

/**
 * Strict YouTube URL handling. Only recognized YouTube hosts/paths and a
 * canonical 11-char video id are accepted; everything else is rejected.
 * The canonical watch URL and thumbnail are always derived server-side
 * from the verified video id — never from user-supplied URL parts.
 */

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
]);

const SHORT_HOSTS = new Set(['youtu.be', 'www.youtu.be']);

export interface ParsedYouTubeUrl {
  videoId: string;
  url: string;
  thumbnailUrl: string;
}

export const canonicalYouTubeUrl = (videoId: string): string =>
  `https://www.youtube.com/watch?v=${videoId}`;

export const youTubeThumbnailUrl = (videoId: string): string =>
  `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;

export const isValidVideoId = (value: unknown): value is string =>
  typeof value === 'string' && VIDEO_ID_PATTERN.test(value);

/** Canonical form for category-name uniqueness (trim/collapse/lowercase). */
export const normalizeCategoryName = (value: string): string =>
  value.trim().replace(/\s+/g, ' ').toLowerCase();

/** Parse + strictly validate a user-pasted YouTube URL. Null when invalid. */
export const parseYouTubeUrl = (raw: unknown): ParsedYouTubeUrl | null => {
  if (typeof raw !== 'string') {return null;}
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) {return null;}

  let candidate = trimmed;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
    // Bare pastes like `youtu.be/<id>` or `youtube.com/watch?v=<id>`.
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {return null;}
  if (parsed.username || parsed.password || parsed.port) {return null;}

  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname.split('/').filter(Boolean);
  let videoId: string | null = null;

  if (SHORT_HOSTS.has(host)) {
    videoId = segments[0] ?? null;
  } else if (YOUTUBE_HOSTS.has(host)) {
    if (segments[0] === 'watch') {
      videoId = parsed.searchParams.get('v');
    } else if (
      segments[0] === 'shorts' ||
      segments[0] === 'live' ||
      segments[0] === 'embed' ||
      segments[0] === 'v'
    ) {
      videoId = segments[1] ?? null;
    }
  }

  if (!isValidVideoId(videoId)) {return null;}

  return {
    videoId,
    url: canonicalYouTubeUrl(videoId),
    thumbnailUrl: youTubeThumbnailUrl(videoId),
  };
};

/* ---------------- oEmbed metadata (best-effort) ---------------- */

export interface YouTubeMetadata {
  title: string;
  channelName: string;
}

/**
 * Best-known metadata per video id, in-process only (serverless instances
 * each keep their own small cache — a miss simply refetches).
 */
const metadataCache = new Map<string, { at: number; meta: YouTubeMetadata }>();
const METADATA_CACHE_TTL_MS = 10 * 60 * 1000;
const METADATA_CACHE_MAX = 500;
const METADATA_TIMEOUT_MS = 3000;

const clip = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/**
 * Fetch title/channel from YouTube's public oEmbed endpoint. The request
 * URL is built ONLY from the verified canonical watch URL (official host),
 * with a short timeout. Any failure returns empty strings — saving a
 * valid video is never blocked by metadata availability.
 */
export const fetchYouTubeMetadata = async (
  videoId: string,
): Promise<YouTubeMetadata> => {
  const empty: YouTubeMetadata = { title: '', channelName: '' };
  if (!isValidVideoId(videoId)) {return empty;}

  const cached = metadataCache.get(videoId);
  if (cached && Date.now() - cached.at < METADATA_CACHE_TTL_MS) {
    return cached.meta;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), METADATA_TIMEOUT_MS);
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      canonicalYouTubeUrl(videoId),
    )}&format=json`;
    const response = await fetch(oembedUrl, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {return empty;}
    const data = (await response.json().catch(() => null)) as
      | Record<string, unknown>
      | null;
    if (!data) {return empty;}

    const meta: YouTubeMetadata = {
      title: clip(data.title, MAX_VIDEO_TITLE_LENGTH),
      channelName: clip(data.author_name, MAX_CHANNEL_NAME_LENGTH),
    };
    if (metadataCache.size >= METADATA_CACHE_MAX) {metadataCache.clear();}
    metadataCache.set(videoId, { at: Date.now(), meta });
    return meta;
  } catch {
    return empty;
  } finally {
    clearTimeout(timer);
  }
};
