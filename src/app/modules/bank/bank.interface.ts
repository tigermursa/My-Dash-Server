import { Document } from 'mongoose';

export const BANK_ACCOUNT_TYPES = [
  'savings',
  'current',
  'salary',
  'other',
] as const;
export type BankAccountType = (typeof BANK_ACCOUNT_TYPES)[number];

export const BANK_TX_TYPES = ['deposit', 'withdrawal', 'adjustment'] as const;
export type BankTxType = (typeof BANK_TX_TYPES)[number];

/** Single supported currency (matches the existing Taka app conventions). */
export const BANK_CURRENCY = 'BDT';

/** Money is stored as integer minor units (poisha = 1/100 taka). */
export const MAX_AMOUNT_MINOR = 1_000_000_000_000; // 10^12 minor = 10^10 taka
export const MAX_TEXT_LENGTH = 200;
export const MAX_NOTE_LENGTH = 500;
export const ACCOUNT_NUMBER_MIN_LENGTH = 4;
export const ACCOUNT_NUMBER_MAX_LENGTH = 34;

export interface IBankAccount extends Document {
  userId: string;
  bankName: string;
  accountHolderName: string;
  accountType: BankAccountType;
  /** AES-256-GCM ciphertext `iv.tag.data` (base64) — never plaintext. */
  accountNumberEnc: string;
  /** HMAC-SHA256 hex of the normalized number, for duplicate detection. */
  accountNumberHash: string;
  /** Last 4 digits, stored for masked display only. */
  accountLast4: string;
  branchName: string;
  routingNumber: string;
  note: string;
  currency: string;
  initialBalanceMinor: number;
  currentBalanceMinor: number;
  isArchived: boolean;
  archivedAt: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IBankTransaction extends Document {
  userId: string;
  accountId: string;
  type: BankTxType;
  /** Signed: deposit > 0, withdrawal < 0, adjustment either sign. */
  amountMinor: number;
  date: string; // YYYY-MM-DD date-only
  description: string;
  category: string;
  note: string;
  /** Balance immediately after this transaction (audit snapshot). */
  resultingBalanceMinor: number;
  /** Optional client-generated idempotency key (unique per account). */
  clientTxId: string;
  /** For corrections: the transaction this entry reverses. */
  reversesTxId: string;
  createdAt?: Date;
  updatedAt?: Date;
}
