import mongoose, { Schema } from 'mongoose';
import { IYouTubeCategory } from './youtube.interface';

const YouTubeCategorySchema: Schema = new Schema<IYouTubeCategory>(
  {
    userId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    normalizedName: { type: String, required: true, trim: true },
    parentId: { type: String, default: null },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);

// One name per user across the whole hierarchy (case/space-insensitive).
YouTubeCategorySchema.index(
  { userId: 1, normalizedName: 1 },
  { unique: true },
);
// Sibling ordering/listing.
YouTubeCategorySchema.index({ userId: 1, parentId: 1, order: 1 });

export const YouTubeCategory = mongoose.model<IYouTubeCategory>(
  'YouTubeCategory',
  YouTubeCategorySchema,
);
