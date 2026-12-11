import { Document } from 'mongoose';

export interface IIdea extends Document {
  userId: string;
  title: string;
  content?: string;
  category?: string;
  tags?: string[];
  pinned?: boolean;
  archived?: boolean;
}

export const IDEA_CATEGORIES_MAX_LENGTH = 60;
