import mongoose, { Schema } from 'mongoose';
import { IBookmark } from './bookmarks.interface';

const BookmarkSchema: Schema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    category: { type: String, trim: true, maxlength: 60, default: 'Other' },
    description: { type: String, trim: true, maxlength: 500 },
    tags: { type: [String], default: [] },
    favorite: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export default mongoose.model<IBookmark>('Bookmark', BookmarkSchema);
