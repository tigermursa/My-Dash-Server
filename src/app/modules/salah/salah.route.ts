import { Router } from 'express';
import {
  getHistory,
  getPreference,
  getRecordForDate,
  updatePrayerStatus,
  updatePreference,
} from './salah.controller';
import { requireSalahEnabled } from '../../middleware/authMiddleware';

const SalahRouter = Router();

// Preference routes stay reachable while the feature is OFF (so it can be
// re-enabled from Settings); record routes require the feature to be enabled.
SalahRouter.get('/preference', getPreference);
SalahRouter.put('/preference', updatePreference);

SalahRouter.get('/date/:date', requireSalahEnabled, getRecordForDate);
SalahRouter.put('/date/:date', requireSalahEnabled, updatePrayerStatus);
SalahRouter.get('/history', requireSalahEnabled, getHistory);

export default SalahRouter;
