import { Request, Response } from 'express';
import * as youtubeService from './youtube.service';
import {
  parseYouTubeUrl,
  fetchYouTubeMetadata,
} from './youtube.util';
import {
  MAX_CATEGORY_NAME_LENGTH,
  MAX_CHANNEL_NAME_LENGTH,
  MAX_VIDEO_TITLE_LENGTH,
} from './youtube.interface';
import * as categoryService from './youtubeCategory.service';
import { isDemoUser } from '../../middleware/demoMiddleware';

/**
 * Identity is derived ONLY from the verified token (req.user) — a
 * client-supplied userId is never read. Demo accounts are read-only:
 * blockDemoWrites at the mount rejects every non-GET with DEMO_RESTRICTED.
 * Envelope B ({message, video|videos}) like the other token-derived modules.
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

/** Optional short string field: undefined when absent/empty. */
const cleanOptionalText = (
  value: unknown,
  field: string,
  max: number,
  res: Response,
): string | null | undefined => {
  if (value === undefined || value === null || value === '') {return undefined;}
  if (typeof value !== 'string' || value.trim().length > max) {
    res.status(400).json({
      message: `${field} must be a string of at most ${max} characters`,
    });
    return null;
  }
  return value.trim();
};

/**
 * Parse an optional id field: undefined = absent, null = explicit clear,
 * string = candidate id (validated downstream), null return + 400 sent
 * for non-string shapes (e.g. operator objects).
 */
const parseOptionalIdField = (
  body: Record<string, unknown>,
  field: string,
  res: Response,
): { present: boolean; value: string | null } => {
  const value = body[field];
  if (value === undefined) {return { present: false, value: null };}
  if (value === null || value === '') {return { present: true, value: null };}
  if (typeof value !== 'string') {
    res.status(400).json({ message: `${field} must be a category id string or null` });
    return { present: true, value: null };
  }
  return { present: true, value };
};

const handleCategoryError = (res: Response, error: unknown): boolean => {
  if (error instanceof categoryService.CategoryError) {
    const status = error.code === 'DUPLICATE_CATEGORY_NAME' ? 409 : 400;
    res.status(status).json({ message: error.message, code: error.code });
    return true;
  }
  if (error instanceof Error && (error as { code?: number }).code === 11000) {
    res.status(409).json({
      message: 'A category or subcategory with this name already exists',
      code: 'DUPLICATE_CATEGORY_NAME',
    });
    return true;
  }
  return false;
};

/** Validate + normalize a (categoryId, subcategoryId) pair; sends 400s. */
const resolveAssignment = async (
  userId: string,
  categoryId: string | null,
  subcategoryId: string | null,
  res: Response,
) => {
  try {
    return await categoryService.validateVideoAssignment(
      userId,
      categoryId,
      subcategoryId,
    );
  } catch (error) {
    if (!handleCategoryError(res, error)) {serverError(res, error);}
    return null;
  }
};

const parseVideoIdParam = (req: Request, res: Response): string | null => {
  const { id } = req.params;
  if (!youtubeService.isValidObjectId(id)) {
    res.status(400).json({ message: 'Invalid video id' });
    return null;
  }
  return id;
};

export const listVideosHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) {return;}
    const videos = await youtubeService.listVideos(userId);
    res.status(200).json({ message: 'YouTube videos fetched successfully', videos });
  } catch (error) {
    serverError(res, error);
  }
};

/** Preview a pasted URL: strict parse + best-effort oEmbed metadata. */
export const previewVideoHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) {return;}
    const body = (req.body ?? {}) as Record<string, unknown>;
    const parsed = parseYouTubeUrl(body.url);
    if (!parsed) {
      res.status(400).json({
        message: 'Please enter a valid YouTube video URL',
        code: 'INVALID_YOUTUBE_URL',
      });
      return;
    }
    const meta = await fetchYouTubeMetadata(parsed.videoId);
    res.status(200).json({
      message: 'YouTube preview fetched successfully',
      preview: {
        videoId: parsed.videoId,
        url: parsed.url,
        thumbnailUrl: parsed.thumbnailUrl,
        title: meta.title,
        channelName: meta.channelName,
      },
    });
  } catch (error) {
    serverError(res, error);
  }
};

export const createVideoHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) {return;}
    const body = (req.body ?? {}) as Record<string, unknown>;

    const parsed = parseYouTubeUrl(body.url);
    if (!parsed) {
      res.status(400).json({
        message: 'Please enter a valid YouTube video URL',
        code: 'INVALID_YOUTUBE_URL',
      });
      return;
    }

    const title = cleanOptionalText(
      body.title,
      'title',
      MAX_VIDEO_TITLE_LENGTH,
      res,
    );
    if (title === null) {return;}
    const channelName = cleanOptionalText(
      body.channelName,
      'channelName',
      MAX_CHANNEL_NAME_LENGTH,
      res,
    );
    if (channelName === null) {return;}

    const categoryField = parseOptionalIdField(body, 'categoryId', res);
    if (res.headersSent) {return;}
    const subcategoryField = parseOptionalIdField(body, 'subcategoryId', res);
    if (res.headersSent) {return;}
    let assignment: { categoryId: string | null; subcategoryId: string | null } | null =
      null;
    if (categoryField.present || subcategoryField.present) {
      assignment = await resolveAssignment(
        userId,
        categoryField.value,
        subcategoryField.value,
        res,
      );
      if (!assignment) {return;}
    }

    const existing = await youtubeService.findVideoByVideoId(
      userId,
      parsed.videoId,
    );
    if (existing) {
      res.status(409).json({
        message:
          'This video is already in your YouTube Watchlist' +
          (existing.status === 'completed' ? ' (Completed).' : '.'),
        code: 'DUPLICATE_VIDEO',
        video: existing,
      });
      return;
    }

    const video = await youtubeService.createVideo(userId, {
      parsed,
      title,
      channelName,
      categoryId: assignment?.categoryId ?? null,
      subcategoryId: assignment?.subcategoryId ?? null,
    });
    res.status(201).json({ message: 'Video saved to Watch Later', video });
  } catch (error) {
    // Unique-index race: another request saved the same video first.
    if (
      error instanceof Error &&
      (error as { code?: number }).code === 11000
    ) {
      res.status(409).json({
        message: 'This video is already in your YouTube Watchlist.',
        code: 'DUPLICATE_VIDEO',
      });
      return;
    }
    serverError(res, error);
  }
};

export const updateVideoHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) {return;}
    const id = parseVideoIdParam(req, res);
    if (!id) {return;}
    const body = (req.body ?? {}) as Record<string, unknown>;

    const patch: {
      title?: string;
      channelName?: string;
      categoryId?: string | null;
      subcategoryId?: string | null;
    } = {};
    if (body.title !== undefined) {
      const title = cleanOptionalText(
        body.title,
        'title',
        MAX_VIDEO_TITLE_LENGTH,
        res,
      );
      if (title === null) {return;}
      if (!title) {
        res.status(400).json({ message: 'Title cannot be empty' });
        return;
      }
      patch.title = title;
    }
    if (body.channelName !== undefined) {
      const channelName = cleanOptionalText(
        body.channelName,
        'channelName',
        MAX_CHANNEL_NAME_LENGTH,
        res,
      );
      if (channelName === null) {return;}
      patch.channelName = channelName ?? '';
    }

    const categoryField = parseOptionalIdField(body, 'categoryId', res);
    if (res.headersSent) {return;}
    const subcategoryField = parseOptionalIdField(body, 'subcategoryId', res);
    if (res.headersSent) {return;}
    if (categoryField.present || subcategoryField.present) {
      const current = await youtubeService.findVideoById(userId, id);
      if (!current) {
        res.status(404).json({ message: 'Video not found' });
        return;
      }
      const assignment = await resolveAssignment(
        userId,
        categoryField.present
          ? categoryField.value
          : (current.categoryId ?? null),
        subcategoryField.present
          ? subcategoryField.value
          : (current.subcategoryId ?? null),
        res,
      );
      if (!assignment) {return;}
      patch.categoryId = assignment.categoryId;
      patch.subcategoryId = assignment.subcategoryId;
    }

    if (Object.keys(patch).length === 0) {
      res.status(400).json({ message: 'Nothing to update' });
      return;
    }

    const video = await youtubeService.updateVideo(userId, id, patch);
    if (!video) {
      res.status(404).json({ message: 'Video not found' });
      return;
    }
    res.status(200).json({ message: 'Video updated successfully', video });
  } catch (error) {
    serverError(res, error);
  }
};

const statusHandler =
  (status: 'completed' | 'watch-later', successMessage: string) =>
  async (req: Request, res: Response): Promise<void> => {
    try {
      const userId = requireUserId(req, res);
      if (!userId) {return;}
      const id = parseVideoIdParam(req, res);
      if (!id) {return;}
      const video = await youtubeService.setVideoStatus(userId, id, status);
      if (!video) {
        res.status(404).json({ message: 'Video not found' });
        return;
      }
      res.status(200).json({ message: successMessage, video });
    } catch (error) {
      serverError(res, error);
    }
  };

export const completeVideoHandler = statusHandler(
  'completed',
  'Video marked as completed',
);

export const watchLaterVideoHandler = statusHandler(
  'watch-later',
  'Video moved back to Watch Later',
);

export const reorderVideosHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) {return;}
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (
      !Array.isArray(body.orderedIds) ||
      body.orderedIds.some((id) => typeof id !== 'string')
    ) {
      res.status(400).json({ message: 'orderedIds must be an array of video ids' });
      return;
    }
    const videos = await youtubeService.reorderVideos(
      userId,
      body.orderedIds as string[],
    );
    res.status(200).json({ message: 'Videos reordered successfully', videos });
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === 'All videos must belong to the current user'
    ) {
      res.status(400).json({
        message: 'All videos must belong to the current user',
        code: 'INVALID_REORDER_IDS',
      });
      return;
    }
    serverError(res, error);
  }
};

export const deleteVideoHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) {return;}
    const id = parseVideoIdParam(req, res);
    if (!id) {return;}
    const deleted = await youtubeService.deleteVideo(userId, id);
    if (!deleted) {
      res.status(404).json({ message: 'Video not found' });
      return;
    }
    res.status(200).json({ message: 'Video deleted successfully', success: true });
  } catch (error) {
    serverError(res, error);
  }
};

/* ---------------- Categories ---------------- */

/**
 * List the user's hierarchy. Non-demo users get the default categories
 * seeded idempotently on first access; demo accounts are read-only, so
 * seeding (a write) is skipped for them.
 */
export const listCategoriesHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) {return;}
    const user = (req as Request & { user?: unknown }).user;
    const categories = isDemoUser(user)
      ? await categoryService.listCategories(userId)
      : await categoryService.ensureDefaultCategories(userId);
    res.status(200).json({
      message: 'YouTube categories fetched successfully',
      categories,
    });
  } catch (error) {
    serverError(res, error);
  }
};

const cleanCategoryName = (
  value: unknown,
  res: Response,
): string | null => {
  if (typeof value !== 'string' || !value.trim()) {
    res.status(400).json({ message: 'Category name is required' });
    return null;
  }
  if (value.trim().length > MAX_CATEGORY_NAME_LENGTH) {
    res.status(400).json({
      message: `Category name must be at most ${MAX_CATEGORY_NAME_LENGTH} characters`,
    });
    return null;
  }
  return value;
};

export const createCategoryHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) {return;}
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = cleanCategoryName(body.name, res);
    if (name === null) {return;}
    const parentField = parseOptionalIdField(body, 'parentId', res);
    if (res.headersSent) {return;}

    const category = await categoryService.createCategory(userId, {
      name,
      parentId: parentField.value,
    });
    res.status(201).json({ message: 'Category created successfully', category });
  } catch (error) {
    if (!handleCategoryError(res, error)) {serverError(res, error);}
  }
};

export const updateCategoryHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) {return;}
    const { id } = req.params;
    if (!youtubeService.isValidObjectId(id)) {
      res.status(400).json({ message: 'Invalid category id' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = cleanCategoryName(body.name, res);
    if (name === null) {return;}

    const category = await categoryService.renameCategory(userId, id, name);
    if (!category) {
      res.status(404).json({ message: 'Category not found' });
      return;
    }
    res.status(200).json({ message: 'Category updated successfully', category });
  } catch (error) {
    if (!handleCategoryError(res, error)) {serverError(res, error);}
  }
};

export const reorderCategoriesHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) {return;}
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (
      !Array.isArray(body.orderedIds) ||
      body.orderedIds.some((id) => typeof id !== 'string')
    ) {
      res.status(400).json({ message: 'orderedIds must be an array of category ids' });
      return;
    }
    // Absent parentId = main-category group; a string scopes to that
    // category's subcategories (validated inside the service).
    let parentId: string | null = null;
    if (body.parentId !== undefined && body.parentId !== null && body.parentId !== '') {
      if (typeof body.parentId !== 'string') {
        res.status(400).json({ message: 'parentId must be a category id string or null' });
        return;
      }
      parentId = body.parentId;
      await categoryService.resolveParentId(userId, parentId);
    }
    const categories = await categoryService.reorderCategories(
      userId,
      parentId,
      body.orderedIds as string[],
    );
    res.status(200).json({ message: 'Categories reordered successfully', categories });
  } catch (error) {
    if (!handleCategoryError(res, error)) {serverError(res, error);}
  }
};

/**
 * Safe delete: videos are never deleted. Subcategories orphan their
 * videos back to the parent category; main categories move videos to
 * `moveToCategoryId` (validated) or Uncategorized.
 */
export const deleteCategoryHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) {return;}
    const { id } = req.params;
    if (!youtubeService.isValidObjectId(id)) {
      res.status(400).json({ message: 'Invalid category id' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const moveField = parseOptionalIdField(body, 'moveToCategoryId', res);
    if (res.headersSent) {return;}

    const result = await categoryService.deleteCategory(
      userId,
      id,
      moveField.value,
    );
    if (!result) {
      res.status(404).json({ message: 'Category not found' });
      return;
    }
    res.status(200).json({
      message: 'Category deleted successfully; videos were kept',
      success: true,
      deletedCategoryIds: result.deletedCategoryIds,
      affectedVideos: result.affectedVideos,
    });
  } catch (error) {
    if (!handleCategoryError(res, error)) {serverError(res, error);}
  }
};
