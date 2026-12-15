import { Document, Types } from 'mongoose';

export type UserRole = 'admin' | 'user' | 'demo';
export type UserStatus = 'pending' | 'approved' | 'rejected';

export interface IUser extends Document {
  // `_id` comes from Document<ObjectId> (Mongoose 8.24 types reject a
  // string redeclaration); use `._id.toString()` where a string is needed.
  username: string;
  email: string;
  password: string;
  role: UserRole;
  status: UserStatus;
  profileImage?: string;
  profileImagePublicId?: string;
  approvedAt?: Date | null;
  approvedBy?: Types.ObjectId | string | null;
  rejectedAt?: Date | null;
  tokenVersion: number;
  isDeleted?: boolean;
  /** Server-owned demo-account flag (see demoMiddleware). Never client-settable.
   *  `demoTodoCount`/`demoNoteSlot` are the atomic claim counters enforcing
   *  demo limits; they are maintained only by server code. */
  isDemo?: boolean;
  demoTodoCount?: number;
  demoNoteSlot?: boolean;
  salahTrackerEnabled?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}
