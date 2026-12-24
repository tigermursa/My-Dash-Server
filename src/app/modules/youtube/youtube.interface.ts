import { Document } from 'mongoose';

export const MAX_VIDEO_TITLE_LENGTH = 200;
export const MAX_CHANNEL_NAME_LENGTH = 100;
export const MAX_CATEGORY_NAME_LENGTH = 60;

export type YouTubeVideoStatus = 'watch-later' | 'completed';

/** One user-saved YouTube video (Watch Later / Completed). */
export interface IYouTubeVideo extends Document {
  userId: string;
  /** Canonical 11-char YouTube video id (unique per user). */
  videoId: string;
  /** Canonical watch URL derived from videoId — never user-supplied raw. */
  url: string;
  title: string;
  channelName: string;
  thumbnailUrl: string;
  status: YouTubeVideoStatus;
  /** Main category id (owned by userId), or null = Uncategorized. */
  categoryId: string | null;
  /** Subcategory id (parentId must equal categoryId), or null. */
  subcategoryId: string | null;
  addedAt: Date;
  completedAt: Date | null;
  order: number;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * One category or subcategory in a user's YouTube library.
 * `parentId === null` → main category; otherwise the id of a main
 * category owned by the same user (exactly one nesting level).
 * `normalizedName` (trimmed, whitespace-collapsed, lowercased) is unique
 * per user across the whole hierarchy.
 */
export interface IYouTubeCategory extends Document {
  userId: string;
  name: string;
  normalizedName: string;
  parentId: string | null;
  order: number;
  createdAt?: Date;
  updatedAt?: Date;
}
