import mongoose, { Schema } from 'mongoose';
import { IPortfolioMessage, IPortfolioVisitor } from './portfolio.interface';

const PortfolioVisitorSchema: Schema = new Schema<IPortfolioVisitor>(
  {
    visitorId: { type: String, required: true, unique: true, index: true },
    ipHash: { type: String, required: true },
    userAgent: { type: String, default: '', maxlength: 500 },
    referrer: { type: String, default: '', maxlength: 500 },
    firstSeenAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
    visitCount: { type: Number, default: 0 },
    isOwner: { type: Boolean, default: false },
  },
  { timestamps: true },
);

PortfolioVisitorSchema.index({ lastSeenAt: -1 });
PortfolioVisitorSchema.index({ firstSeenAt: -1 });

const PortfolioMessageSchema: Schema = new Schema<IPortfolioMessage>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    // Optional: visitors may leave no email (stored as '').
    email: { type: String, default: '', trim: true, maxlength: 254 },
    subject: { type: String, default: '', trim: true, maxlength: 200 },
    message: { type: String, required: true, trim: true, maxlength: 5000 },
    ipHash: { type: String, default: '' },
    userAgent: { type: String, default: '', maxlength: 500 },
    referrer: { type: String, default: '', maxlength: 500 },
    visitorId: { type: String, default: '' },
    read: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);

PortfolioMessageSchema.index({ createdAt: -1 });
PortfolioMessageSchema.index({ read: 1, createdAt: -1 });

export const PortfolioVisitor = mongoose.model<IPortfolioVisitor>(
  'PortfolioVisitor',
  PortfolioVisitorSchema,
);

export const PortfolioMessage = mongoose.model<IPortfolioMessage>(
  'PortfolioMessage',
  PortfolioMessageSchema,
);
