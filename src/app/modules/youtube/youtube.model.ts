import mongoose, { Schema } from 'mongoose';
import { IYouTubeVideo } from './youtube.interface';

const YouTubeVideoSchema: Schema = new Schema<IYouTubeVideo>(
  {
    userId: { type: String, required: true, index: true },
    videoId: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    channelName: { type: String, default: '', trim: true, maxlength: 100 },
    thumbnailUrl: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['watch-later', 'completed'],
      default: 'watch-later',
      required: true,
    },
    // Nullable so pre-category videos stay valid and read as Uncategorized.
    categoryId: { type: String, default: null },
    subcategoryId: { type: String, default: null },
    addedAt: { type: Date, default: Date.now, required: true },
    completedAt: { type: Date, default: null },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);

// The same video can never exist twice for one user (across both lists).
YouTubeVideoSchema.index({ userId: 1, videoId: 1 }, { unique: true });
// List/sort queries per user + status.
YouTubeVideoSchema.index({ userId: 1, status: 1, addedAt: -1 });
YouTubeVideoSchema.index({ userId: 1, status: 1, completedAt: -1 });
YouTubeVideoSchema.index({ userId: 1, order: 1 });
YouTubeVideoSchema.index({ userId: 1, categoryId: 1 });
YouTubeVideoSchema.index({ userId: 1, subcategoryId: 1 });

export const YouTubeVideo = mongoose.model<IYouTubeVideo>(
  'YouTubeVideo',
  YouTubeVideoSchema,
);
