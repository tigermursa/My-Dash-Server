import { IIdea } from './ideas.interface';
import Idea from './ideas.model';
import NotepadModel from '../notepad/notepad.model';

/** Convert legacy rich-text (HTML) idea content to plain text for migration. */
export const htmlToPlainText = (html: string): string =>
  html
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/**
 * One-time migration: if the user has no ideas yet but still has legacy
 * Page-14 blob content (`contentIdea`), import it as a plain-text idea and
 * clear the blob so it is never imported twice (even if the idea is deleted).
 */
const migrateLegacyIdea = async (userId: string): Promise<void> => {
  const count = await Idea.countDocuments({ userId }).exec();
  if (count > 0) return;

  const legacy = await NotepadModel.findOne({ userId })
    .select('contentIdea')
    .lean()
    .exec();
  const text = legacy?.contentIdea ? htmlToPlainText(legacy.contentIdea) : '';
  if (!text) return;

  const firstLine = text.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  const title = (firstLine.slice(0, 80) || 'Imported idea').trim();

  await new Idea({
    userId,
    title,
    content: text,
    category: 'Imported',
    tags: [],
    pinned: false,
    archived: false,
  }).save();

  await NotepadModel.findOneAndUpdate(
    { userId },
    { contentIdea: '' },
  ).exec();
};

export const getAllIdeas = async (userId: string): Promise<IIdea[]> => {
  try {
    await migrateLegacyIdea(userId);
    return await Idea.find({ userId })
      .sort({ pinned: -1, updatedAt: -1 })
      .exec();
  } catch (error) {
    throw new Error('Failed to fetch ideas');
  }
};

export const createIdea = async (ideaData: IIdea): Promise<IIdea> => {
  try {
    const newIdea = new Idea(ideaData);
    return await newIdea.save();
  } catch (error) {
    throw new Error('Failed to create idea');
  }
};

export const updateIdea = async (
  userId: string,
  ideaId: string,
  updateData: Partial<IIdea>,
): Promise<IIdea | null> => {
  try {
    return await Idea.findOneAndUpdate(
      { _id: ideaId, userId },
      { $set: updateData },
      { new: true, runValidators: true },
    ).exec();
  } catch (error) {
    throw new Error('Failed to update idea');
  }
};

export const deleteIdea = async (
  userId: string,
  ideaId: string,
): Promise<IIdea | null> => {
  try {
    return await Idea.findOneAndDelete({ _id: ideaId, userId }).exec();
  } catch (error) {
    throw new Error('Failed to delete idea');
  }
};
