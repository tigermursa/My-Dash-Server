import mongoose from 'mongoose';
import { YouTubeVideo } from './youtube.model';
import { YouTubeVideoStatus } from './youtube.interface';
import {
  ParsedYouTubeUrl,
  fetchYouTubeMetadata,
} from './youtube.util';

/**
 * Every query is scoped by the token-derived userId. A video belonging to
 * another user is indistinguishable from a missing one (callers map the
 * null result to 404).
 */

export const listVideos = async (userId: string) =>
  YouTubeVideo.find({ userId }).sort({ addedAt: -1 }).lean();

export const findVideoByVideoId = async (userId: string, videoId: string) =>
  YouTubeVideo.findOne({ userId, videoId }).lean();

export const findVideoById = async (userId: string, id: string) =>
  YouTubeVideo.findOne({ _id: id, userId }).lean();

export interface CreateVideoInput {
  parsed: ParsedYouTubeUrl;
  /** User-entered/edited title; wins over oEmbed when non-empty. */
  title?: string;
  channelName?: string;
  /** Pre-validated by validateVideoAssignment in the controller. */
  categoryId?: string | null;
  subcategoryId?: string | null;
}

export const createVideo = async (
  userId: string,
  input: CreateVideoInput,
) => {
  const { parsed } = input;
  const needsMeta = !input.title?.trim() || !input.channelName?.trim();
  const meta = needsMeta
    ? await fetchYouTubeMetadata(parsed.videoId)
    : { title: '', channelName: '' };

  const last = await YouTubeVideo.findOne({ userId })
    .sort({ order: -1 })
    .select('order')
    .lean();

  const video = await YouTubeVideo.create({
    userId,
    videoId: parsed.videoId,
    url: parsed.url,
    title: input.title?.trim() || meta.title || 'Untitled video',
    channelName: input.channelName?.trim() || meta.channelName || '',
    thumbnailUrl: parsed.thumbnailUrl,
    status: 'watch-later',
    categoryId: input.categoryId ?? null,
    subcategoryId: input.subcategoryId ?? null,
    addedAt: new Date(),
    completedAt: null,
    order: (last?.order ?? -1) + 1,
  });
  return video.toObject();
};

export const updateVideo = async (
  userId: string,
  id: string,
  patch: {
    title?: string;
    channelName?: string;
    categoryId?: string | null;
    subcategoryId?: string | null;
  },
) =>
  YouTubeVideo.findOneAndUpdate(
    { _id: id, userId },
    { $set: patch },
    { new: true, runValidators: true },
  ).lean();

/**
 * Move between lists. Completing stamps completedAt (an already-completed
 * video keeps its original completion date); moving back clears it.
 * The record itself is never deleted by a status change.
 */
export const setVideoStatus = async (
  userId: string,
  id: string,
  status: YouTubeVideoStatus,
) => {
  const existing = await YouTubeVideo.findOne({ _id: id, userId })
    .select('status completedAt')
    .lean();
  if (!existing) {return null;}

  const completedAt =
    status === 'completed'
      ? existing.status === 'completed' && existing.completedAt
        ? existing.completedAt
        : new Date()
      : null;

  return YouTubeVideo.findOneAndUpdate(
    { _id: id, userId },
    { $set: { status, completedAt } },
    { new: true, runValidators: true },
  ).lean();
}

export const reorderVideos = async (
  userId: string,
  orderedIds: string[],
) => {
  const uniqueIds = [...new Set(orderedIds)];
  const owned = await YouTubeVideo.find({
    userId,
    _id: { $in: uniqueIds },
  })
    .select('_id')
    .lean();
  if (owned.length !== uniqueIds.length) {
    throw new Error('All videos must belong to the current user');
  }

  const bulkOps = uniqueIds.map((id, index) => ({
    updateOne: {
      filter: { _id: id, userId },
      update: { $set: { order: index } },
    },
  }));
  if (bulkOps.length > 0) {
    await YouTubeVideo.bulkWrite(bulkOps as never);
  }
  return listVideos(userId);
};

export const deleteVideo = async (
  userId: string,
  id: string,
): Promise<boolean> => {
  const deleted = await YouTubeVideo.findOneAndDelete({
    _id: id,
    userId,
  }).lean();
  return deleted !== null;
};

export const isValidObjectId = (value: string): boolean =>
  mongoose.Types.ObjectId.isValid(value);
