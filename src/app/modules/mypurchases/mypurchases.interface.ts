import { Document } from 'mongoose';

export interface IProduct extends Document {
  /** Token-derived creator (internal; stripped from API responses). */
  ownerId?: string;
  id?: string;
  name: string;
  url: string;
  purchaseDate: Date;
  warranty?: string;
  guarantee?: string;
  price: string;
  usingDays: number;
}
