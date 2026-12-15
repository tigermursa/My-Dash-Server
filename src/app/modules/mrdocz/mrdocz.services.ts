import { DocumentDTO } from './mrdocz.interface';
import { DocumentMongoose, DocumentModel } from './mrdocz.model';

/**
 * Owner-aware access (added 2026-12-15): new records are stamped with the
 * token-derived creator. Reads see own records plus legacy unowned rows
 * (sister-app compatibility); another user's owned record behaves as
 * not-found for reads/writes/deletes. Response DTOs never include ownerId.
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
  update: Record<string, unknown>,
): Record<string, unknown> => {
  const { ownerId: _o, _id: _i, id: _d, ...rest } = update;
  return rest;
};

const toDTO = (doc: DocumentModel): DocumentDTO => {
  const js = doc.toJSON() as unknown as DocumentModel & { id: string };
  return {
    id: js.id,
    name: js.name,
    url: js.url,
    createdAt: js.createdAt.toISOString(),
    category: js.category,
    isDeleted: js.isDeleted,
  };
};

export class DocumentService {
  static async create(
    payload: Omit<DocumentDTO, 'id' | 'createdAt'>,
    userId?: string,
  ): Promise<DocumentDTO> {
    const doc = new DocumentMongoose({ ...payload, ownerId: userId });
    await doc.save();
    return toDTO(doc);
  }

  static async getAll(userId?: string): Promise<DocumentDTO[]> {
    const docs = await DocumentMongoose.find(visibleFilter(userId)).sort({
      createdAt: -1,
    });
    return docs.map(toDTO);
  }

  static async getById(
    id: string,
    userId?: string,
  ): Promise<DocumentDTO | null> {
    const doc = await DocumentMongoose.findById(id);
    if (!isReadable(doc, userId)) return null;
    return toDTO(doc as DocumentModel);
  }

  static async updateById(
    id: string,
    update: Partial<Omit<DocumentDTO, 'id' | 'createdAt'>>,
    userId?: string,
  ): Promise<DocumentDTO | null> {
    const existing = await DocumentMongoose.findById(id);
    if (!isReadable(existing, userId)) return null;
    const $set = stripOwner(update as Record<string, unknown>);
    if (existing && !existing.ownerId && userId) $set.ownerId = userId;
    const doc = await DocumentMongoose.findByIdAndUpdate(id, $set, {
      new: true,
      runValidators: true,
    });
    return doc ? toDTO(doc) : null;
  }

  static async deleteById(id: string, userId?: string): Promise<boolean> {
    const existing = await DocumentMongoose.findById(id);
    if (!isReadable(existing, userId)) return false;
    const res = await DocumentMongoose.findByIdAndDelete(id);
    return res != null;
  }

  static async markAsDeleted(id: string, userId?: string): Promise<boolean> {
    const existing = await DocumentMongoose.findById(id);
    if (!isReadable(existing, userId)) return false;
    const updated = await DocumentMongoose.findByIdAndUpdate(
      id,
      { isDeleted: true },
      { new: true },
    );
    return updated != null;
  }
}
