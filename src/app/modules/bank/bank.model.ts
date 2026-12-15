import mongoose, { Schema } from 'mongoose';
import {
  BANK_ACCOUNT_TYPES,
  BANK_CURRENCY,
  BANK_TX_TYPES,
  IBankAccount,
  IBankTransaction,
} from './bank.interface';

/**
 * Personal Bank accounts + ledger. Balances are integer minor units.
 * Every query is scoped by the token-derived userId; the account number
 * exists only as AES-256-GCM ciphertext + HMAC blind index + last4.
 */

const BankAccountSchema: Schema = new Schema<IBankAccount>(
  {
    userId: { type: String, required: true, index: true },
    bankName: { type: String, required: true, trim: true, maxlength: 200 },
    accountHolderName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    accountType: {
      type: String,
      required: true,
      enum: BANK_ACCOUNT_TYPES as unknown as string[],
      default: 'savings',
    },
    accountNumberEnc: { type: String, required: true },
    accountNumberHash: { type: String, required: true },
    accountLast4: { type: String, required: true, maxlength: 4 },
    branchName: { type: String, default: '', trim: true, maxlength: 200 },
    routingNumber: { type: String, default: '', trim: true, maxlength: 34 },
    note: { type: String, default: '', trim: true, maxlength: 500 },
    currency: { type: String, required: true, default: BANK_CURRENCY },
    initialBalanceMinor: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: (v: number) => Number.isInteger(v),
        message: 'initialBalanceMinor must be an integer',
      },
    },
    currentBalanceMinor: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: (v: number) => Number.isInteger(v),
        message: 'currentBalanceMinor must be an integer',
      },
    },
    isArchived: { type: Boolean, default: false, index: true },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// Fast duplicate checks per owner.
BankAccountSchema.index({ userId: 1, accountNumberHash: 1 });

const BankTransactionSchema: Schema = new Schema<IBankTransaction>(
  {
    userId: { type: String, required: true, index: true },
    accountId: { type: String, required: true, index: true },
    type: {
      type: String,
      required: true,
      enum: BANK_TX_TYPES as unknown as string[],
    },
    amountMinor: {
      type: Number,
      required: true,
      validate: {
        validator: (v: number) => Number.isInteger(v) && v !== 0,
        message: 'amountMinor must be a nonzero integer',
      },
    },
    date: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true, maxlength: 200 },
    category: { type: String, default: '', trim: true, maxlength: 100 },
    note: { type: String, default: '', trim: true, maxlength: 500 },
    resultingBalanceMinor: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: (v: number) => Number.isInteger(v),
        message: 'resultingBalanceMinor must be an integer',
      },
    },
    clientTxId: { type: String, default: '', trim: true, maxlength: 100 },
    reversesTxId: { type: String, default: '', trim: true },
  },
  { timestamps: true },
);

// Newest-first history per account; idempotency key unique when present
// (partial index leaves legacy/empty keys unconstrained).
BankTransactionSchema.index({ accountId: 1, date: -1, createdAt: -1 });
BankTransactionSchema.index(
  { accountId: 1, clientTxId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientTxId: { $type: 'string', $ne: '' } },
  },
);

export const BankAccount = mongoose.model<IBankAccount>(
  'BankAccount',
  BankAccountSchema,
);

export const BankTransaction = mongoose.model<IBankTransaction>(
  'BankTransaction',
  BankTransactionSchema,
);
