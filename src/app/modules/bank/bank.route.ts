import { NextFunction, Request, Response, Router } from 'express';
import {
  archiveAccountHandler,
  createAccountHandler,
  createCorrectionHandler,
  createDepositHandler,
  createWithdrawalHandler,
  deleteAccountHandler,
  getAccountHandler,
  getSummaryHandler,
  listAccountsHandler,
  listTransactionsHandler,
  restoreAccountHandler,
  updateAccountHandler,
} from './bank.controller';

const BankRouter = Router();

/**
 * Per-user write rate limit (in-process, mirrors demoMiddleware style):
 * 60 write requests/minute per authenticated user. Reads are not limited
 * here beyond the global guards at the mount.
 */
const writeWindows = new Map<string, { start: number; count: number }>();
const WRITE_LIMIT = 60;
const WRITE_WINDOW_MS = 60_000;

const bankWriteRateLimit = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  if (req.method === 'GET' || req.method === 'HEAD') {
    next();
    return;
  }
  const userId = (req as Request & { user?: { _id?: { toString(): string } } })
    .user?._id?.toString();
  if (!userId) {
    next();
    return;
  }
  const now = Date.now();
  const win = writeWindows.get(userId);
  if (!win || now - win.start >= WRITE_WINDOW_MS) {
    writeWindows.set(userId, { start: now, count: 1 });
    next();
    return;
  }
  win.count += 1;
  if (win.count > WRITE_LIMIT) {
    res.status(429).json({
      success: false,
      message: 'Too many bank requests. Please slow down and try again.',
      code: 'BANK_RATE_LIMITED',
    });
    return;
  }
  next();
};

// Identity is token-derived in-controller; demo blocked at the app.ts
// mount (blockDemoAccess); ownership is verified in every service query.
BankRouter.use(bankWriteRateLimit);

BankRouter.get('/summary', getSummaryHandler);
BankRouter.get('/accounts', listAccountsHandler);
BankRouter.post('/accounts', createAccountHandler);
BankRouter.get('/accounts/:id', getAccountHandler);
BankRouter.put('/accounts/:id', updateAccountHandler);
BankRouter.delete('/accounts/:id', deleteAccountHandler);
BankRouter.post('/accounts/:id/archive', archiveAccountHandler);
BankRouter.post('/accounts/:id/restore', restoreAccountHandler);
BankRouter.get('/accounts/:id/transactions', listTransactionsHandler);
BankRouter.post('/accounts/:id/deposits', createDepositHandler);
BankRouter.post('/accounts/:id/withdrawals', createWithdrawalHandler);
BankRouter.post('/accounts/:id/corrections', createCorrectionHandler);

export default BankRouter;
