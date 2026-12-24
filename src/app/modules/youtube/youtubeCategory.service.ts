import mongoose from 'mongoose';
import { YouTubeCategory } from './youtubeCategory.model';
import { YouTubeVideo } from './youtube.model';
import { normalizeCategoryName } from './youtube.util';

/**
 * Category hierarchy service (one nesting level). Every query is scoped
 * by the token-derived userId; another user's category is invisible.
 * Normalized names are unique per user across the whole hierarchy
 * (enforced here for clean 409s and by a unique index as backstop).
 */

export const DEFAULT_MAIN_CATEGORIES = [
  'Business',
  'Health',
  'Entertainment',
  'Learning',
] as const;

export const DEFAULT_LEARNING_SUBCATEGORIES = [
  'Web Development',
  'Artificial Intelligence (AI)',
  'Programming',
  'Language Learning',
  'Design',
  'Other Learning',
] as const;

export class CategoryError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export const findCategoryById = async (userId: string, id: string) =>
  YouTubeCategory.findOne({ _id: id, userId }).lean();

export const listCategories = async (userId: string) =>
  YouTubeCategory.find({ userId })
    .sort({ order: 1, createdAt: 1 })
    .lean();

/**
 * Idempotently seed the default categories for a user. Existing names
 * (in any case/spacing) are skipped, so re-running never duplicates and
 * a user's own same-named category is never shadowed. Also normalizes
 * pre-category video docs (missing categoryId) to explicit nulls —
 * videos themselves (titles/dates/status) are untouched.
 */
export const ensureDefaultCategories = async (userId: string) => {
  const existing = await YouTubeCategory.find({ userId })
    .select('normalizedName')
    .lean();
  const taken = new Set(existing.map((c) => c.normalizedName));

  const missingMains = DEFAULT_MAIN_CATEGORIES.filter(
    (name) => !taken.has(normalizeCategoryName(name)),
  );

  let createdMains: Array<{ _id: { toString(): string }; name: string }> =
    [];
  if (missingMains.length > 0) {
    const count = await YouTubeCategory.countDocuments({
      userId,
      parentId: null,
    });
    createdMains = await YouTubeCategory.insertMany(
      missingMains.map((name, i) => ({
        userId,
        name,
        normalizedName: normalizeCategoryName(name),
        parentId: null,
        order: count + i,
      })),
    );
  }

  // Learning subcategories (under the user's Learning category, seeded
  // just now or pre-existing).
  const learning =
    createdMains.find((c) => c.name === 'Learning') ??
    (await YouTubeCategory.findOne({
      userId,
      normalizedName: normalizeCategoryName('Learning'),
      parentId: null,
    })
      .select('_id name')
      .lean());
  if (learning) {
    const missingSubs = DEFAULT_LEARNING_SUBCATEGORIES.filter(
      (name) => !taken.has(normalizeCategoryName(name)),
    );
    if (missingSubs.length > 0) {
      const subCount = await YouTubeCategory.countDocuments({
        userId,
        parentId: learning._id.toString(),
      });
      await YouTubeCategory.insertMany(
        missingSubs.map((name, i) => ({
          userId,
          name,
          normalizedName: normalizeCategoryName(name),
          parentId: learning._id.toString(),
          order: subCount + i,
        })),
      );
    }
  }

  // Legacy videos predating categories: pin missing fields to null.
  const hasLegacy = await YouTubeVideo.findOne({
    userId,
    categoryId: { $exists: false },
  })
    .select('_id')
    .lean();
  if (hasLegacy) {
    await YouTubeVideo.updateMany(
      { userId, categoryId: { $exists: false } },
      { $set: { categoryId: null, subcategoryId: null } },
    );
  }

  return listCategories(userId);
};

const assertNameAvailable = async (
  userId: string,
  normalizedName: string,
  excludeId?: string,
) => {
  const clash = await YouTubeCategory.findOne({
    userId,
    normalizedName,
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  })
    .select('_id')
    .lean();
  if (clash) {
    throw new CategoryError(
      'DUPLICATE_CATEGORY_NAME',
      'A category or subcategory with this name already exists',
    );
  }
};

/** Validate a parent reference: null (main) or an owned MAIN category. */
export const resolveParentId = async (
  userId: string,
  parentId: string | null | undefined,
): Promise<string | null> => {
  if (parentId === null || parentId === undefined || parentId === '') {
    return null;
  }
  if (typeof parentId !== 'string' || !mongoose.Types.ObjectId.isValid(parentId)) {
    throw new CategoryError('INVALID_CATEGORY', 'Invalid parent category');
  }
  const parent = await findCategoryById(userId, parentId);
  if (!parent || parent.parentId !== null) {
    throw new CategoryError(
      'INVALID_CATEGORY',
      'Parent must be one of your main categories',
    );
  }
  return parentId;
};

export const createCategory = async (
  userId: string,
  input: { name: string; parentId?: string | null },
) => {
  const name = input.name.trim().replace(/\s+/g, ' ');
  const normalizedName = normalizeCategoryName(name);
  await assertNameAvailable(userId, normalizedName);
  const parentId = await resolveParentId(userId, input.parentId);
  const siblingCount = await YouTubeCategory.countDocuments({
    userId,
    parentId,
  });
  const created = await YouTubeCategory.create({
    userId,
    name,
    normalizedName,
    parentId,
    order: siblingCount,
  });
  return created.toObject();
};

export const renameCategory = async (
  userId: string,
  id: string,
  rawName: string,
) => {
  const name = rawName.trim().replace(/\s+/g, ' ');
  const normalizedName = normalizeCategoryName(name);
  await assertNameAvailable(userId, normalizedName, id);
  return YouTubeCategory.findOneAndUpdate(
    { _id: id, userId },
    { $set: { name, normalizedName } },
    { new: true, runValidators: true },
  ).lean();
};

/** Reorder within one sibling group (parentId null = main categories). */
export const reorderCategories = async (
  userId: string,
  parentId: string | null,
  orderedIds: string[],
) => {
  const uniqueIds = [...new Set(orderedIds)];
  const owned = await YouTubeCategory.find({
    userId,
    parentId,
    _id: { $in: uniqueIds },
  })
    .select('_id')
    .lean();
  if (owned.length !== uniqueIds.length) {
    throw new CategoryError(
      'INVALID_REORDER_IDS',
      'All categories must belong to the current user and this group',
    );
  }
  if (uniqueIds.length > 0) {
    await YouTubeCategory.bulkWrite(
      uniqueIds.map((id, index) => ({
        updateOne: {
          filter: { _id: id, userId },
          update: { $set: { order: index } },
        },
      })) as never,
    );
  }
  return listCategories(userId);
};

export interface DeleteCategoryResult {
  deletedCategoryIds: string[];
  affectedVideos: number;
}

/**
 * Delete a category WITHOUT ever deleting videos.
 * - Subcategory: its videos keep the parent category, subcategoryId→null.
 * - Main category: its subcategory docs go too; affected videos move to
 *   `moveToCategoryId` (validated owned main category) or Uncategorized.
 */
export const deleteCategory = async (
  userId: string,
  id: string,
  moveToCategoryId: string | null,
): Promise<DeleteCategoryResult | null> => {
  const category = await findCategoryById(userId, id);
  if (!category) {
    return null;
  }

  if (category.parentId !== null) {
    const res = await YouTubeVideo.updateMany(
      { userId, subcategoryId: id },
      { $set: { subcategoryId: null } },
    );
    await YouTubeCategory.deleteOne({ _id: id, userId });
    return { deletedCategoryIds: [id], affectedVideos: res.modifiedCount };
  }

  let target: string | null = null;
  if (moveToCategoryId) {
    if (moveToCategoryId === id) {
      throw new CategoryError(
        'INVALID_MOVE_TARGET',
        'Videos cannot be moved to the category being deleted',
      );
    }
    target = await resolveParentId(userId, moveToCategoryId);
  }

  const subs = await YouTubeCategory.find({ userId, parentId: id })
    .select('_id')
    .lean();
  const subIds = subs.map((s) => s._id.toString());

  const affected = await YouTubeVideo.countDocuments({
    userId,
    $or: [{ categoryId: id }, { subcategoryId: { $in: subIds } }],
  });
  await YouTubeVideo.updateMany(
    { userId, $or: [{ categoryId: id }, { subcategoryId: { $in: subIds } }] },
    { $set: { categoryId: target, subcategoryId: null } },
  );
  await YouTubeCategory.deleteMany({
    userId,
    _id: { $in: [id, ...subIds] },
  });
  return {
    deletedCategoryIds: [id, ...subIds],
    affectedVideos: affected,
  };
};

/**
 * Validate a (categoryId, subcategoryId) assignment for a video.
 * Returns the normalized pair to store. Throws CategoryError (400s)
 * when the category is not an owned main category, or the subcategory
 * does not belong to that category.
 */
export const validateVideoAssignment = async (
  userId: string,
  categoryId: string | null,
  subcategoryId: string | null,
): Promise<{ categoryId: string | null; subcategoryId: string | null }> => {
  if (!categoryId) {
    if (subcategoryId) {
      throw new CategoryError(
        'INVALID_SUBCATEGORY',
        'A subcategory requires a main category',
      );
    }
    return { categoryId: null, subcategoryId: null };
  }
  if (!mongoose.Types.ObjectId.isValid(categoryId)) {
    throw new CategoryError('INVALID_CATEGORY', 'Invalid category');
  }
  const category = await findCategoryById(userId, categoryId);
  if (!category || category.parentId !== null) {
    throw new CategoryError(
      'INVALID_CATEGORY',
      'Category not found',
    );
  }
  if (!subcategoryId) {
    return { categoryId, subcategoryId: null };
  }
  if (!mongoose.Types.ObjectId.isValid(subcategoryId)) {
    throw new CategoryError('INVALID_SUBCATEGORY', 'Invalid subcategory');
  }
  const subcategory = await findCategoryById(userId, subcategoryId);
  if (!subcategory || subcategory.parentId !== categoryId) {
    throw new CategoryError(
      'INVALID_SUBCATEGORY',
      'Subcategory does not belong to the selected category',
    );
  }
  return { categoryId, subcategoryId };
};
