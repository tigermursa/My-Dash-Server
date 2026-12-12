import mongoose, { Schema } from 'mongoose';
import { INotes } from './notes.interface';

const NotesSchema: Schema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    content: { type: String, maxlength: 50000, default: '' },
    // Vector drawing JSON ({version:1, elements:[...]}), validated in controller.
    drawing: {
      type: Schema.Types.Mixed,
      default: { version: 1, elements: [] },
    },
    noteType: {
      type: String,
      enum: ['text', 'drawing', 'mixed'],
      default: 'text',
    },
    pinned: { type: Boolean, default: false },
    tags: { type: [String], default: [] },
  },
  { timestamps: true },
);

export default mongoose.model<INotes>('PersonalNote', NotesSchema);
