import { Router } from 'express';
import {
  completeVideoHandler,
  createCategoryHandler,
  createVideoHandler,
  deleteCategoryHandler,
  deleteVideoHandler,
  listCategoriesHandler,
  listVideosHandler,
  previewVideoHandler,
  reorderCategoriesHandler,
  reorderVideosHandler,
  updateCategoryHandler,
  updateVideoHandler,
  watchLaterVideoHandler,
} from './youtube.controller';

const YouTubeRouter = Router();

// Identity is token-derived in-controller; demo accounts are read-only
// (blockDemoWrites at the mount): GET works, every write is 403.
YouTubeRouter.get('/categories', listCategoriesHandler);
YouTubeRouter.post('/categories', createCategoryHandler);
YouTubeRouter.put('/categories/reorder', reorderCategoriesHandler);
YouTubeRouter.patch('/categories/:id', updateCategoryHandler);
YouTubeRouter.delete('/categories/:id', deleteCategoryHandler);
YouTubeRouter.get('/videos', listVideosHandler);
YouTubeRouter.post('/preview', previewVideoHandler);
YouTubeRouter.post('/videos', createVideoHandler);
YouTubeRouter.put('/videos/reorder', reorderVideosHandler);
YouTubeRouter.patch('/videos/:id', updateVideoHandler);
YouTubeRouter.post('/videos/:id/complete', completeVideoHandler);
YouTubeRouter.post('/videos/:id/watch-later', watchLaterVideoHandler);
YouTubeRouter.delete('/videos/:id', deleteVideoHandler);

export default YouTubeRouter;
