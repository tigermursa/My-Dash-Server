import { IProduct } from './mypurchases.interface';
import { Product } from './mypurchases.model';

/**
 * Owner-aware access (added 2026-12-15): creates are stamped with the
 * token-derived owner; reads see own rows plus legacy unowned rows
 * (sister-app compatibility); another user's owned row behaves as
 * not-found. `ownerId` is stripped from all API responses (model toJSON).
 */
const visibleFilter = (userId?: string): Record<string, unknown> =>
  userId
    ? { $or: [{ ownerId: userId }, { ownerId: { $exists: false } }] }
    : {};

const isReadable = (
  doc: { ownerId?: string } | null,
  userId?: string,
): boolean =>
  !!doc && (!doc.ownerId || !userId || doc.ownerId === userId);

const stripOwner = (
  update: Partial<Omit<IProduct, 'id' | 'usingDays'>>,
): Partial<Omit<IProduct, 'id' | 'usingDays'>> => {
  const { ownerId: _o, _id: _i, id: _d, ...rest } = update as Record<
    string,
    unknown
  >;
  return rest as Partial<Omit<IProduct, 'id' | 'usingDays'>>;
};

const create = async (
  payload: Omit<IProduct, 'id' | 'usingDays'>,
  userId?: string,
): Promise<IProduct> => {
  const { ownerId: _ignored, ...rest } = payload as Record<string, unknown>;
  const product = new Product({ ...rest, ownerId: userId });
  await product.save();
  return product.toJSON() as unknown as IProduct;
};

const getAll = async (userId?: string): Promise<IProduct[]> => {
  const products = await Product.find(visibleFilter(userId)).sort({
    purchaseDate: -1,
  });
  return products.map((p) => p.toJSON() as unknown as IProduct);
};

const getById = async (
  id: string,
  userId?: string,
): Promise<IProduct | null> => {
  const product = await Product.findById(id);
  if (!isReadable(product, userId)) return null;
  return product ? (product.toJSON() as unknown as IProduct) : null;
};

const updateById = async (
  id: string,
  update: Partial<Omit<IProduct, 'id' | 'usingDays'>>,
  userId?: string,
): Promise<IProduct | null> => {
  const existing = await Product.findById(id);
  if (!isReadable(existing, userId)) return null;
  const $set = stripOwner(update);
  if (existing && !existing.ownerId && userId) {
    ($set as Record<string, unknown>).ownerId = userId;
  }
  const updated = await Product.findByIdAndUpdate(id, $set, {
    new: true,
    runValidators: true,
  });
  return updated ? (updated.toJSON() as unknown as IProduct) : null;
};

const deleteById = async (id: string, userId?: string): Promise<boolean> => {
  const existing = await Product.findById(id);
  if (!isReadable(existing, userId)) return false;
  const deleted = await Product.findByIdAndDelete(id);
  return deleted != null;
};

export const MyPurchasesService = {
  create,
  getAll,
  getById,
  updateById,
  deleteById,
};
