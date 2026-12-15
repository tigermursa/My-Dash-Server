import { BankAccount, BankTransaction } from './bank.model';
import {
  BankAccountType,
  BankTxType,
  IBankAccount,
} from './bank.interface';
import {
  encryptAccountNumber,
  getBankEncryptionKey,
  hashAccountNumber,
  last4Of,
  normalizeAccountNumber,
} from './bankCrypto';

/** Strict YYYY-MM-DD validation against real calendar components (no TZ shift). */
export const isValidDateString = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
};

/** Public DTO — masked number only; ciphertext/hash never leave the server. */
export interface BankAccountView {
  _id: string;
  bankName: string;
  accountHolderName: string;
  accountType: BankAccountType;
  maskedAccountNumber: string;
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

export interface BankTransactionView {
  _id: string;
  accountId: string;
  type: BankTxType;
  amountMinor: number;
  date: string;
  description: string;
  category: string;
  note: string;
  resultingBalanceMinor: number;
  reversesTxId: string;
  createdAt?: Date;
}

const toAccountView = (doc: {
  _id: unknown;
  bankName: string;
  accountHolderName: string;
  accountType: BankAccountType;
  accountLast4: string;
  branchName?: string;
  routingNumber?: string;
  note?: string;
  currency: string;
  initialBalanceMinor: number;
  currentBalanceMinor: number;
  isArchived?: boolean;
  archivedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}): BankAccountView => ({
  _id: String(doc._id),
  bankName: doc.bankName,
  accountHolderName: doc.accountHolderName,
  accountType: doc.accountType,
  maskedAccountNumber: `****${doc.accountLast4}`,
  branchName: doc.branchName ?? '',
  routingNumber: doc.routingNumber ?? '',
  note: doc.note ?? '',
  currency: doc.currency,
  initialBalanceMinor: doc.initialBalanceMinor,
  currentBalanceMinor: doc.currentBalanceMinor,
  isArchived: doc.isArchived === true,
  archivedAt: doc.archivedAt ?? null,
  ...(doc.createdAt ? { createdAt: doc.createdAt } : {}),
  ...(doc.updatedAt ? { updatedAt: doc.updatedAt } : {}),
});

const toTxView = (doc: {
  _id: unknown;
  accountId: string;
  type: BankTxType;
  amountMinor: number;
  date: string;
  description: string;
  category: string;
  note: string;
  resultingBalanceMinor: number;
  reversesTxId: string;
  createdAt?: Date;
}): BankTransactionView => ({
  _id: String(doc._id),
  accountId: doc.accountId,
  type: doc.type,
  amountMinor: doc.amountMinor,
  date: doc.date,
  description: doc.description,
  category: doc.category ?? '',
  note: doc.note ?? '',
  resultingBalanceMinor: doc.resultingBalanceMinor,
  reversesTxId: doc.reversesTxId ?? '',
  ...(doc.createdAt ? { createdAt: doc.createdAt } : {}),
});

export const findOwnedAccount = async (
  userId: string,
  accountId: string,
): Promise<IBankAccount | null> =>
  BankAccount.findOne({ _id: accountId, userId }).exec();

export const listAccounts = async (
  userId: string,
  includeArchived: boolean,
): Promise<{ accounts: BankAccountView[]; totalBalanceMinor: number }> => {
  const filter: Record<string, unknown> = { userId };
  if (!includeArchived) filter.isArchived = { $ne: true };
  const docs = await BankAccount.find(filter)
    .sort({ isArchived: 1, createdAt: -1 })
    .lean()
    .exec();
  const totalBalanceMinor = docs
    .filter((d) => d.isArchived !== true)
    .reduce((sum, d) => sum + d.currentBalanceMinor, 0);
  return { accounts: docs.map(toAccountView), totalBalanceMinor };
};

export const getSummary = async (
  userId: string,
): Promise<{
  totalBalanceMinor: number;
  activeAccountCount: number;
  archivedAccountCount: number;
}> => {
  const docs = await BankAccount.find({ userId })
    .select('currentBalanceMinor isArchived')
    .lean()
    .exec();
  let totalBalanceMinor = 0;
  let activeAccountCount = 0;
  let archivedAccountCount = 0;
  for (const d of docs) {
    if (d.isArchived === true) archivedAccountCount += 1;
    else {
      activeAccountCount += 1;
      totalBalanceMinor += d.currentBalanceMinor;
    }
  }
  return { totalBalanceMinor, activeAccountCount, archivedAccountCount };
};

export interface CreateAccountInput {
  bankName: string;
  accountHolderName: string;
  accountType: BankAccountType;
  accountNumber: string; // plaintext only in memory; encrypted before save
  branchName: string;
  routingNumber: string;
  note: string;
  initialBalanceMinor: number;
}

export type CreateAccountResult =
  | { ok: true; account: BankAccountView }
  | { ok: false; reason: 'duplicate' | 'encryption-unavailable' };

export const createAccount = async (
  userId: string,
  input: CreateAccountInput,
): Promise<CreateAccountResult> => {
  const key = getBankEncryptionKey();
  if (!key) return { ok: false, reason: 'encryption-unavailable' };
  const normalized = normalizeAccountNumber(input.accountNumber);
  const accountNumberHash = hashAccountNumber(key, normalized);
  const dupe = await BankAccount.findOne({
    userId,
    accountNumberHash,
    isArchived: { $ne: true },
  })
    .select('_id')
    .lean()
    .exec();
  if (dupe) return { ok: false, reason: 'duplicate' };
  const created = await BankAccount.create({
    userId,
    bankName: input.bankName,
    accountHolderName: input.accountHolderName,
    accountType: input.accountType,
    accountNumberEnc: encryptAccountNumber(key, normalized),
    accountNumberHash,
    accountLast4: last4Of(normalized),
    branchName: input.branchName,
    routingNumber: input.routingNumber,
    note: input.note,
    initialBalanceMinor: input.initialBalanceMinor,
    currentBalanceMinor: input.initialBalanceMinor,
  });
  return { ok: true, account: toAccountView(created.toObject()) };
};

export interface UpdateAccountInput {
  bankName?: string;
  accountHolderName?: string;
  accountType?: BankAccountType;
  branchName?: string;
  routingNumber?: string;
  note?: string;
  accountNumber?: string; // optional rotation; re-encrypted server-side
}

export type UpdateAccountResult =
  | { ok: true; account: BankAccountView }
  | { ok: false; reason: 'not-found' | 'duplicate' | 'encryption-unavailable' };

export const updateAccount = async (
  userId: string,
  accountId: string,
  input: UpdateAccountInput,
): Promise<UpdateAccountResult> => {
  const $set: Record<string, unknown> = {};
  if (input.bankName !== undefined) $set.bankName = input.bankName;
  if (input.accountHolderName !== undefined)
    $set.accountHolderName = input.accountHolderName;
  if (input.accountType !== undefined) $set.accountType = input.accountType;
  if (input.branchName !== undefined) $set.branchName = input.branchName;
  if (input.routingNumber !== undefined)
    $set.routingNumber = input.routingNumber;
  if (input.note !== undefined) $set.note = input.note;

  if (input.accountNumber !== undefined) {
    const key = getBankEncryptionKey();
    if (!key) return { ok: false, reason: 'encryption-unavailable' };
    const normalized = normalizeAccountNumber(input.accountNumber);
    const accountNumberHash = hashAccountNumber(key, normalized);
    const dupe = await BankAccount.findOne({
      userId,
      accountNumberHash,
      _id: { $ne: accountId },
      isArchived: { $ne: true },
    })
      .select('_id')
      .lean()
      .exec();
    if (dupe) return { ok: false, reason: 'duplicate' };
    $set.accountNumberEnc = encryptAccountNumber(key, normalized);
    $set.accountNumberHash = accountNumberHash;
    $set.accountLast4 = last4Of(normalized);
  }

  const updated = await BankAccount.findOneAndUpdate(
    { _id: accountId, userId },
    { $set },
    { new: true, runValidators: true },
  ).exec();
  if (!updated) return { ok: false, reason: 'not-found' };
  return { ok: true, account: toAccountView(updated.toObject()) };
};

export const setArchived = async (
  userId: string,
  accountId: string,
  archived: boolean,
): Promise<BankAccountView | null> => {
  const updated = await BankAccount.findOneAndUpdate(
    { _id: accountId, userId },
    {
      $set: {
        isArchived: archived,
        archivedAt: archived ? new Date() : null,
      },
    },
    { new: true, runValidators: true },
  ).exec();
  return updated ? toAccountView(updated.toObject()) : null;
};

/** Delete is allowed only with zero transactions (history is never erased). */
export const deleteAccountIfNoHistory = async (
  userId: string,
  accountId: string,
): Promise<'deleted' | 'not-found' | 'has-history'> => {
  const account = await findOwnedAccount(userId, accountId);
  if (!account) return 'not-found';
  const txCount = await BankTransaction.countDocuments({
    accountId,
    userId,
  }).exec();
  if (txCount > 0) return 'has-history';
  await BankAccount.deleteOne({ _id: accountId, userId }).exec();
  return 'deleted';
};

export interface ApplyTxInput {
  type: BankTxType;
  /** Signed amount that will be applied to the balance. */
  signedAmountMinor: number;
  date: string;
  description: string;
  category: string;
  note: string;
  clientTxId: string;
  reversesTxId: string;
}

export type ApplyTxResult =
  | { ok: true; transaction: BankTransactionView; account: BankAccountView }
  | {
      ok: false;
      reason: 'not-found' | 'archived' | 'insufficient' | 'duplicate';
    };

/**
 * Apply a ledger entry atomically on the account document:
 * - deposits/positive adjustments: unconditional $inc (balance may grow);
 * - withdrawals/negative adjustments: conditional $inc guarded by
 *   `currentBalanceMinor >= |amount|`, so concurrent requests can never
 *   overdraw (single-document atomicity — no multi-doc transaction or
 *   replica-set transaction support is assumed).
 * The transaction row is then written with the resulting-balance
 * snapshot; `clientTxId` is unique per account for idempotency.
 */
export const applyTransaction = async (
  userId: string,
  accountId: string,
  input: ApplyTxInput,
): Promise<ApplyTxResult> => {
  const account = await findOwnedAccount(userId, accountId);
  if (!account) return { ok: false, reason: 'not-found' };
  if (account.isArchived === true) return { ok: false, reason: 'archived' };

  if (input.clientTxId) {
    const existing = await BankTransaction.findOne({
      accountId,
      clientTxId: input.clientTxId,
      userId,
    })
      .select('_id')
      .lean()
      .exec();
    if (existing) return { ok: false, reason: 'duplicate' };
  }

  const negative = input.signedAmountMinor < 0;
  const filter: Record<string, unknown> = {
    _id: accountId,
    userId,
    isArchived: { $ne: true },
  };
  if (negative) {
    filter.currentBalanceMinor = { $gte: -input.signedAmountMinor };
  }
  const updated = await BankAccount.findOneAndUpdate(
    filter,
    { $inc: { currentBalanceMinor: input.signedAmountMinor } },
    { new: true, runValidators: true },
  ).exec();
  if (!updated) {
    // Balance was conditional — distinguish insufficient from archived.
    return { ok: false, reason: 'insufficient' };
  }

  try {
    const tx = await BankTransaction.create({
      userId,
      accountId,
      type: input.type,
      amountMinor: input.signedAmountMinor,
      date: input.date,
      description: input.description,
      category: input.category,
      note: input.note,
      resultingBalanceMinor: updated.currentBalanceMinor,
      clientTxId: input.clientTxId,
      reversesTxId: input.reversesTxId,
    });
    return {
      ok: true,
      transaction: toTxView(tx.toObject()),
      account: toAccountView(updated.toObject()),
    };
  } catch (err) {
    // Lost an idempotency race after applying: compensate by reversing
    // the balance change so balance and ledger stay consistent.
    const code = (err as { code?: number })?.code;
    if (code === 11000) {
      await BankAccount.findOneAndUpdate(
        { _id: accountId, userId },
        { $inc: { currentBalanceMinor: -input.signedAmountMinor } },
      ).exec();
      return { ok: false, reason: 'duplicate' };
    }
    throw err;
  }
};

/**
 * Auditable correction: append an offsetting `adjustment` that reverses
 * the original transaction in full. Originals are never edited/deleted.
 * A negative offset (reversing a deposit) is guarded by available
 * balance exactly like a withdrawal.
 */
export const createCorrection = async (
  userId: string,
  accountId: string,
  originalTxId: string,
  input: { date: string; note: string; clientTxId: string },
): Promise<ApplyTxResult | { ok: false; reason: 'original-not-found' }> => {
  const original = await BankTransaction.findOne({
    _id: originalTxId,
    accountId,
    userId,
  })
    .lean()
    .exec();
  if (!original) return { ok: false, reason: 'original-not-found' };
  return applyTransaction(userId, accountId, {
    type: 'adjustment',
    signedAmountMinor: -original.amountMinor,
    date: input.date,
    description: `Correction of ${original.type}: ${original.description}`,
    category: original.category ?? '',
    note: input.note,
    clientTxId: input.clientTxId,
    reversesTxId: String(original._id),
  });
};

export interface TxListInput {
  type?: BankTxType;
  from?: string;
  to?: string;
  search?: string;
  page: number;
  limit: number;
}

export const listTransactions = async (
  userId: string,
  accountId: string,
  input: TxListInput,
): Promise<{
  transactions: BankTransactionView[];
  total: number;
  page: number;
  totalPages: number;
  depositsMinor: number;
  withdrawalsMinor: number;
  adjustmentsMinor: number;
} | null> => {
  const account = await findOwnedAccount(userId, accountId);
  if (!account) return null;

  const filter: Record<string, unknown> = { accountId, userId };
  if (input.type) filter.type = input.type;
  if (input.from || input.to) {
    filter.date = {
      ...(input.from ? { $gte: input.from } : {}),
      ...(input.to ? { $lte: input.to } : {}),
    };
  }
  if (input.search) {
    const escaped = input.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(escaped, 'i');
    filter.$or = [
      { description: rx },
      { note: rx },
      { category: rx },
    ];
  }

  const [docs, total, totals] = await Promise.all([
    BankTransaction.find(filter)
      .sort({ date: -1, createdAt: -1 })
      .skip((input.page - 1) * input.limit)
      .limit(input.limit)
      .lean()
      .exec(),
    BankTransaction.countDocuments(filter).exec(),
    BankTransaction.aggregate<{ _id: string; total: number }>([
      { $match: filter },
      { $group: { _id: '$type', total: { $sum: '$amountMinor' } } },
    ]),
  ]);

  let depositsMinor = 0;
  let withdrawalsMinor = 0;
  let adjustmentsMinor = 0;
  for (const row of totals) {
    if (row._id === 'deposit') depositsMinor = row.total;
    else if (row._id === 'withdrawal') withdrawalsMinor = -row.total;
    else if (row._id === 'adjustment') adjustmentsMinor = row.total;
  }

  return {
    transactions: docs.map(toTxView),
    total,
    page: input.page,
    totalPages: Math.max(1, Math.ceil(total / input.limit)),
    depositsMinor,
    withdrawalsMinor,
    adjustmentsMinor,
  };
};
