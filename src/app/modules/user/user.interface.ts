import { Document, Types } from 'mongoose';

export type UserRole = 'admin' | 'user' | 'demo';
export type UserStatus = 'pending' | 'approved' | 'rejected';

export interface IUser extends Document {
  _id: string;
  username: string;
  email: string;
  password: string;
  role: UserRole;
  status: UserStatus;
  profileImage?: string;
  approvedAt?: Date | null;
  approvedBy?: Types.ObjectId | string | null;
  rejectedAt?: Date | null;
  tokenVersion: number;
  isDeleted?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}
