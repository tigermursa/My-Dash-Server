import mongoose, { Model } from 'mongoose';
import { IUser } from './user.interface';

const userSchema = new mongoose.Schema<IUser>(
  {
    username: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    password: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: ['admin', 'user', 'demo'],
      default: 'user',
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      required: true,
    },
    profileImage: {
      type: String,
      required: false,
    },
    // Cloudinary public_id of profileImage (for cleanup on replace).
    profileImagePublicId: {
      type: String,
      required: false,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    rejectedAt: {
      type: Date,
      default: null,
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
    isDeleted: {
      type: Boolean,
      required: false,
      default: false,
    },
    // Server-owned demo flag + atomic limit claims (never client-settable).
    isDemo: { type: Boolean, default: false },
    demoTodoCount: { type: Number, default: 0 },
    demoNoteSlot: { type: Boolean, default: false },
    // Daily Salah Tracker feature toggle (missing on legacy docs = enabled).
    salahTrackerEnabled: { type: Boolean, default: true },
  },
  {
    timestamps: true,
  },
);

export const User: Model<IUser> = mongoose.model<IUser>('User', userSchema);
