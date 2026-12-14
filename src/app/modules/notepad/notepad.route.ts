import { Router } from 'express';
import {
  getContentNotePadController,
  getContentIdeaController,
  updateContentNotePadController,
  updateContentIdeaController,
  clearContentNotePadController,
  clearContentIdeaController,
} from './notepad.controller';
import {
  blockDemoWrites,
  demoNotepadWriteGuard,
} from '../../middleware/demoMiddleware';

const router = Router();

router.get('/notepad/:userId', getContentNotePadController);
router.get('/idea/:userId', getContentIdeaController);

router.patch('/notepad/:userId', demoNotepadWriteGuard, updateContentNotePadController);
router.patch('/idea/:userId', blockDemoWrites, updateContentIdeaController);

router.patch('/notepad/clear/:userId', demoNotepadWriteGuard, clearContentNotePadController);
router.patch('/idea/clear/:userId', blockDemoWrites, clearContentIdeaController);

export default router;
