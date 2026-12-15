import { Schema, model, Document as MongooseDocument } from 'mongoose';

export interface DocumentModel extends MongooseDocument {
  /** Token-derived creator. Absent on legacy rows (treated as shared). */
  ownerId?: string;
  name: string;
  url: string;
  createdAt: Date;
  category?: string;
  isDeleted?: boolean;
}

const DocumentSchema = new Schema<DocumentModel>(
  {
    ownerId: { type: String, index: true },
    name: { type: String, required: true, trim: true },
    url: { type: String, required: true, unique: true },
    createdAt: { type: Date, default: () => new Date(), immutable: true },
    category: { type: String, default: undefined },
    isDeleted: { type: Boolean, default: false },
  },
  {
    toJSON: {
      virtuals: true,
      versionKey: false,
      transform(doc, ret) {
        ret.id = ret._id.toString();
        delete (ret as unknown as Record<string, unknown>)._id;
        delete (ret as unknown as Record<string, unknown>).ownerId;
      },
    },
  },
);

export const DocumentMongoose = model<DocumentModel>(
  'Document',
  DocumentSchema,
);
