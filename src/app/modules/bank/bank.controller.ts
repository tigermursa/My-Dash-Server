import { Request, Response } from 'express';
import * as bankService from './bank.service';
import {
  ACCOUNT_NUMBER_MAX_LENGTH,
  ACCOUNT_NUMBER_MIN_LENGTH,
  BANK_ACCOUNT_TYPES,
  BANK_TX_TYPES,
  BankAccountType,
  BankTxType,
  MAX_AMOUNT_MINOR,
  MAX_NOTE_LENGTH,
  MAX_TEXT_LENGTH,
} from './bank.interface';

/**
 * Identity is derived ONLY from the verified token (req.user). Any
 * userId/accountId/ownerId in params/query/body is never trusted as an
 * owner — the accountId path param is only a lookup key, always scoped
 * by the token userId in every service query. Admins get no special
 * access to other users' bank data. The full account number is accepted
 * on create/update, encrypted server-side, and never returned.
 */
const tokenUserId = (req: Request): string | null =>
  (req as Request & { user?: { _id?: { toString(): string } } }).user?._id?.toString() ??
  null;

const serverError = (res: Response, error: unknown) =>
  res.status(500).json({
    message:
      error instanceof Error ? error.message : 'An unexpected error occurred',
  });

const requireUserId = (req: Request, res: Response): string | null => {
  const userId = tokenUserId(req);
  if (!userId) {
    res.status(401).json({ message: 'Unauthorized' });
    return null;
  }
  return userId;
};

const validAccountId = (res: Response, id: string | undefined): id is string => {
  if (!id || !/^[a-f\d]{24}$/i.test(id)) {
    res.status(400).json({ message: 'Invalid account id' });
    return false;
  }
  return true;
};

const encryptionUnavailable = (res: Response) =>
  res.status(503).json({
    message:
      'Bank account encryption is not configured on the server. Set BANK_DATA_ENCRYPTION_KEY (32-byte hex) before creating bank accounts.',
    code: 'BANK_ENCRYPTION_NOT_CONFIGURED',
  });

const isIntInRange = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

const cleanText = (
  v: unknown,
  field: string,
  res: Response,
  max = MAX_TEXT_LENGTH,
): string | null => {
  if (typeof v !== 'string' || !v.trim()) {
    res.status(400).json({ message: `${field} is required` });
    return null;
  }
  if (v.trim().length > max) {
    res.status(400).json({ message: `${field} must be at most ${max} characters` });
    return null;
  }
  return v.trim();
};

const cleanOptional = (
  v: unknown,
  field: string,
  res: Response,
  max = MAX_TEXT_LENGTH,
): string | null => {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v !== 'string' || v.trim().length > max) {
    res.status(400).json({ message: `${field} must be a string of at most ${max} characters` });
    return null;
  }
  return v.trim();
};

const cleanAccountNumber = (v: unknown, res: Response): string | null => {
  if (typeof v !== 'string' || !v.trim()) {
    res.status(400).json({ message: 'accountNumber is required' });
    return null;
  }
  const normalized = v.replace(/[\s-]/g, '');
  if (
    normalized.length < ACCOUNT_NUMBER_MIN_LENGTH ||
    normalized.length > ACCOUNT_NUMBER_MAX_LENGTH ||
    !/^[A-Za-z0-9]+$/.test(normalized)
  ) {
    res.status(400).json({
      message: `accountNumber must be ${ACCOUNT_NUMBER_MIN_LENGTH}-${ACCOUNT_NUMBER_MAX_LENGTH} letters/digits`,
    });
    return null;
  }
  return v;
};

const cleanDate = (v: unknown, res: Response): string | null => {
  if (!bankService.isValidDateString(v)) {
    res.status(400).json({ message: 'date must be a valid YYYY-MM-DD date' });
    return null;
  }
  return v;
};

/* ---------------- Accounts ---------------- */

export const listAccountsHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const includeArchived = req.query.includeArchived === 'true';
    const { accounts, totalBalanceMinor } = await bankService.listAccounts(
      userId,
      includeArchived,
    );
    res.status(200).json({
      message: 'Bank accounts fetched successfully',
      accounts,
      totalBalanceMinor,
    });
  } catch (error) {
    serverError(res, error);
  }
};

export const getSummaryHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const summary = await bankService.getSummary(userId);
    res.status(200).json({ message: 'Bank summary fetched successfully', summary });
  } catch (error) {
    serverError(res, error);
  }
};

export const createAccountHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const body = (req.body ?? {}) as Record<string, unknown>;

    const bankName = cleanText(body.bankName, 'bankName', res);
    if (bankName === null) return;
    const accountHolderName = cleanText(
      body.accountHolderName,
      'accountHolderName',
      res,
    );
    if (accountHolderName === null) return;
    const accountNumber = cleanAccountNumber(body.accountNumber, res);
    if (accountNumber === null) return;

    const accountType = (body.accountType ?? 'savings') as BankAccountType;
    if (!(BANK_ACCOUNT_TYPES as readonly unknown[]).includes(accountType)) {
      res.status(400).json({
        message: `accountType must be one of: ${BANK_ACCOUNT_TYPES.join(', ')}`,
      });
      return;
    }
    if (!isIntInRange(body.initialBalanceMinor, 0, MAX_AMOUNT_MINOR)) {
      res.status(400).json({
        message: `initialBalanceMinor must be an integer between 0 and ${MAX_AMOUNT_MINOR}`,
      });
      return;
    }
    const branchName = cleanOptional(
      body.branchName,
      'branchName',
      res,
    );
    if (branchName === null) return;
    const routingNumber = cleanOptional(
      body.routingNumber,
      'routingNumber',
      res,
      34,
    );
    if (routingNumber === null) return;
    const note = cleanOptional(body.note, 'note', res, MAX_NOTE_LENGTH);
    if (note === null) return;

    const result = await bankService.createAccount(userId, {
      bankName,
      accountHolderName,
      accountType,
      accountNumber,
      branchName,
      routingNumber,
      note,
      initialBalanceMinor: body.initialBalanceMinor,
    });
    if (!result.ok) {
      if (result.reason === 'encryption-unavailable') {
        encryptionUnavailable(res);
        return;
      }
      res.status(409).json({
        message: 'An active account with this account number already exists',
        code: 'DUPLICATE_ACCOUNT',
      });
      return;
    }
    res.status(201).json({
      message: 'Bank account created successfully',
      account: result.account,
    });
  } catch (error) {
    serverError(res, error);
  }
};

export const getAccountHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const { id } = req.params;
    if (!validAccountId(res, id)) return;
    const account = await bankService.findOwnedAccount(userId, id);
    if (!account) {
      res.status(404).json({ message: 'Bank account not found' });
      return;
    }
    const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
    const limit = Math.min(
      50,
      Math.max(1, parseInt(String(req.query.limit ?? '20'), 10) || 20),
    );
    const history = await bankService.listTransactions(userId, id, { page, limit });
    res.status(200).json({
      message: 'Bank account fetched successfully',
      account: {
        _id: String(account._id),
        bankName: account.bankName,
        accountHolderName: account.accountHolderName,
        accountType: account.accountType,
        maskedAccountNumber: `****${account.accountLast4}`,
        branchName: account.branchName ?? '',
        routingNumber: account.routingNumber ?? '',
        note: account.note ?? '',
        currency: account.currency,
        initialBalanceMinor: account.initialBalanceMinor,
        currentBalanceMinor: account.currentBalanceMinor,
        isArchived: account.isArchived === true,
        archivedAt: account.archivedAt ?? null,
        createdAt: account.createdAt,
        updatedAt: account.updatedAt,
      },
      transactions: history?.transactions ?? [],
    });
  } catch (error) {
    serverError(res, error);
  }
};

export const updateAccountHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const { id } = req.params;
    if (!validAccountId(res, id)) return;
    const body = (req.body ?? {}) as Record<string, unknown>;

    // Allowlist only — balance/userId/currency/enc fields are never settable.
    const input: bankService.UpdateAccountInput = {};
    if (body.bankName !== undefined) {
      const v = cleanText(body.bankName, 'bankName', res);
      if (v === null) return;
      input.bankName = v;
    }
    if (body.accountHolderName !== undefined) {
      const v = cleanText(body.accountHolderName, 'accountHolderName', res);
      if (v === null) return;
      input.accountHolderName = v;
    }
    if (body.accountType !== undefined) {
      if (!(BANK_ACCOUNT_TYPES as readonly unknown[]).includes(body.accountType)) {
        res.status(400).json({
          message: `accountType must be one of: ${BANK_ACCOUNT_TYPES.join(', ')}`,
        });
        return;
      }
      input.accountType = body.accountType as BankAccountType;
    }
    if (body.branchName !== undefined) {
      const v = cleanOptional(body.branchName, 'branchName', res);
      if (v === null) return;
      input.branchName = v;
    }
    if (body.routingNumber !== undefined) {
      const v = cleanOptional(body.routingNumber, 'routingNumber', res, 34);
      if (v === null) return;
      input.routingNumber = v;
    }
    if (body.note !== undefined) {
      const v = cleanOptional(body.note, 'note', res, MAX_NOTE_LENGTH);
      if (v === null) return;
      input.note = v;
    }
    if (body.accountNumber !== undefined) {
      const v = cleanAccountNumber(body.accountNumber, res);
      if (v === null) return;
      input.accountNumber = v;
    }

    const result = await bankService.updateAccount(userId, id, input);
    if (!result.ok) {
      if (result.reason === 'not-found') {
        res.status(404).json({ message: 'Bank account not found' });
      } else if (result.reason === 'encryption-unavailable') {
        encryptionUnavailable(res);
      } else {
        res.status(409).json({
          message: 'An active account with this account number already exists',
          code: 'DUPLICATE_ACCOUNT',
        });
      }
      return;
    }
    res.status(200).json({
      message: 'Bank account updated successfully',
      account: result.account,
    });
  } catch (error) {
    serverError(res, error);
  }
};

export const archiveAccountHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const { id } = req.params;
    if (!validAccountId(res, id)) return;
    const account = await bankService.setArchived(userId, id, true);
    if (!account) {
      res.status(404).json({ message: 'Bank account not found' });
      return;
    }
    res.status(200).json({ message: 'Bank account archived', account });
  } catch (error) {
    serverError(res, error);
  }
};

export const restoreAccountHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const { id } = req.params;
    if (!validAccountId(res, id)) return;
    const account = await bankService.setArchived(userId, id, false);
    if (!account) {
      res.status(404).json({ message: 'Bank account not found' });
      return;
    }
    res.status(200).json({ message: 'Bank account restored', account });
  } catch (error) {
    serverError(res, error);
  }
};

export const deleteAccountHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const { id } = req.params;
    if (!validAccountId(res, id)) return;
    const result = await bankService.deleteAccountIfNoHistory(userId, id);
    if (result === 'not-found') {
      res.status(404).json({ message: 'Bank account not found' });
      return;
    }
    if (result === 'has-history') {
      res.status(409).json({
        message:
          'This account has transaction history and cannot be permanently deleted. Archive it instead.',
        code: 'ACCOUNT_HAS_HISTORY',
      });
      return;
    }
    res.status(200).json({ message: 'Bank account deleted', success: true });
  } catch (error) {
    serverError(res, error);
  }
};

/* ---------------- Transactions ---------------- */

const handleApplyResult = (
  res: Response,
  result: Awaited<ReturnType<typeof bankService.applyTransaction>>,
): void => {
  if (!result.ok) {
    if (result.reason === 'not-found') {
      res.status(404).json({ message: 'Bank account not found' });
    } else if (result.reason === 'archived') {
      res.status(409).json({
        message: 'This account is archived. Restore it before recording transactions.',
        code: 'ACCOUNT_ARCHIVED',
      });
    } else if (result.reason === 'insufficient') {
      res.status(400).json({
        message: 'Insufficient balance for this withdrawal.',
        code: 'INSUFFICIENT_BALANCE',
      });
    } else {
      res.status(409).json({
        message: 'Duplicate transaction submission ignored.',
        code: 'DUPLICATE_TRANSACTION',
      });
    }
    return;
  }
  res.status(201).json({
    message: 'Transaction recorded successfully',
    transaction: result.transaction,
    account: result.account,
  });
};

const parseTxBody = (
  req: Request,
  res: Response,
): {
  amountMinor: number;
  date: string;
  description: string;
  category: string;
  note: string;
  clientTxId: string;
} | null => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (!isIntInRange(body.amountMinor, 1, MAX_AMOUNT_MINOR)) {
    res.status(400).json({
      message: `amountMinor must be an integer between 1 and ${MAX_AMOUNT_MINOR}`,
    });
    return null;
  }
  const date = cleanDate(body.date, res);
  if (date === null) return null;
  const description = cleanText(body.description, 'description', res);
  if (description === null) return null;
  const category = cleanOptional(body.category, 'category', res, 100);
  if (category === null) return null;
  const note = cleanOptional(body.note, 'note', res, MAX_NOTE_LENGTH);
  if (note === null) return null;
  const clientTxId =
    typeof body.clientTxId === 'string' && body.clientTxId.trim()
      ? body.clientTxId.trim().slice(0, 100)
      : '';
  return {
    amountMinor: body.amountMinor,
    date,
    description,
    category,
    note,
    clientTxId,
  };
};

export const createDepositHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const { id } = req.params;
    if (!validAccountId(res, id)) return;
    const parsed = parseTxBody(req, res);
    if (!parsed) return;
    const result = await bankService.applyTransaction(userId, id, {
      type: 'deposit',
      signedAmountMinor: parsed.amountMinor,
      date: parsed.date,
      description: parsed.description,
      category: parsed.category,
      note: parsed.note,
      clientTxId: parsed.clientTxId,
      reversesTxId: '',
    });
    handleApplyResult(res, result);
  } catch (error) {
    serverError(res, error);
  }
};

export const createWithdrawalHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const { id } = req.params;
    if (!validAccountId(res, id)) return;
    const parsed = parseTxBody(req, res);
    if (!parsed) return;
    const result = await bankService.applyTransaction(userId, id, {
      type: 'withdrawal',
      signedAmountMinor: -parsed.amountMinor,
      date: parsed.date,
      description: parsed.description,
      category: parsed.category,
      note: parsed.note,
      clientTxId: parsed.clientTxId,
      reversesTxId: '',
    });
    handleApplyResult(res, result);
  } catch (error) {
    serverError(res, error);
  }
};

export const createCorrectionHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const { id } = req.params;
    if (!validAccountId(res, id)) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const originalTxId = body.originalTxId;
    if (typeof originalTxId !== 'string' || !/^[a-f\d]{24}$/i.test(originalTxId)) {
      res.status(400).json({ message: 'originalTxId must be a valid transaction id' });
      return;
    }
    const date = cleanDate(body.date ?? new Date().toISOString().slice(0, 10), res);
    if (date === null) return;
    const note = cleanOptional(body.note, 'note', res, MAX_NOTE_LENGTH);
    if (note === null) return;
    const clientTxId =
      typeof body.clientTxId === 'string' && body.clientTxId.trim()
        ? body.clientTxId.trim().slice(0, 100)
        : '';
    const result = await bankService.createCorrection(userId, id, originalTxId, {
      date,
      note,
      clientTxId,
    });
    if (!result.ok && result.reason === 'original-not-found') {
      res.status(404).json({ message: 'Original transaction not found' });
      return;
    }
    handleApplyResult(res, result);
  } catch (error) {
    serverError(res, error);
  }
};

export const listTransactionsHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const { id } = req.params;
    if (!validAccountId(res, id)) return;

    const q = req.query as Record<string, string | undefined>;
    let type: BankTxType | undefined;
    if (q.type) {
      if (!(BANK_TX_TYPES as readonly string[]).includes(q.type)) {
        res.status(400).json({
          message: `type must be one of: ${BANK_TX_TYPES.join(', ')}`,
        });
        return;
      }
      type = q.type as BankTxType;
    }
    let from: string | undefined;
    let to: string | undefined;
    if (q.from !== undefined) {
      if (!bankService.isValidDateString(q.from)) {
        res.status(400).json({ message: 'from must be a valid YYYY-MM-DD date' });
        return;
      }
      from = q.from;
    }
    if (q.to !== undefined) {
      if (!bankService.isValidDateString(q.to)) {
        res.status(400).json({ message: 'to must be a valid YYYY-MM-DD date' });
        return;
      }
      to = q.to;
    }
    if (from && to && from > to) {
      res.status(400).json({ message: 'from must be on or before to' });
      return;
    }
    const page = Math.max(1, parseInt(String(q.page ?? '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(q.limit ?? '20'), 10) || 20));
    const search = q.search ? String(q.search).slice(0, 100) : undefined;

    const result = await bankService.listTransactions(userId, id, {
      type,
      from,
      to,
      search,
      page,
      limit,
    });
    if (!result) {
      res.status(404).json({ message: 'Bank account not found' });
      return;
    }
    res.status(200).json({
      message: 'Bank transactions fetched successfully',
      ...result,
    });
  } catch (error) {
    serverError(res, error);
  }
};
