import mongoose, { Schema } from 'mongoose';
import { IIdea } from './ideas.interface';

const IdeaSchema: Schema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    content: { type: String, trim: true, maxlength: 20000, default: '' },
    category: { type: String, trim: true, maxlength: 60 },
    tags: { type: [String], default: [] },
    pinned: { type: Boolean, default: false },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export default mongoose.model<IIdea>('Idea', IdeaSchema);
