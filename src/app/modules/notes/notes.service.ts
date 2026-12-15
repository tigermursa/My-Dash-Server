import PersonalNote from './notes.model';
import NotepadModel from '../notepad/notepad.model';
import { INotes, NoteSummary } from './notes.interface';

/** Strip HTML tags to test whether rich-text content has any real text. */
export const hasTextContent = (html?: string): boolean =>
  !!html &&
  html
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .trim().length > 0;

export const deriveNoteType = (note: {
  content?: string;
  drawing?: { elements?: unknown[] };
}): 'text' | 'drawing' | 'mixed' => {
  const text = hasTextContent(note.content);
  const drawing = Array.isArray(note.drawing?.elements) && note.drawing.elements.length > 0;
  if (text && drawing) return 'mixed';
  if (drawing) return 'drawing';
  return 'text';
};

/**
 * One-time migration (mirrors ideas.service): if the user has no personal
 * notes yet but still has legacy Page-3 blob content (`contentNotePad`),
 * import it verbatim as a rich-text note and clear the blob so it is never
 * imported twice (even if the imported note is later deleted).
 */
const migrateLegacyNotepad = async (userId: string): Promise<void> => {
  const count = await PersonalNote.countDocuments({ userId }).exec();
  if (count > 0) return;

  const legacy = await NotepadModel.findOne({ userId })
    .select('contentNotePad')
    .lean()
    .exec();
  if (!legacy?.contentNotePad || !hasTextContent(legacy.contentNotePad)) return;

  await new PersonalNote({
    userId,
    title: 'My existing note',
    content: legacy.contentNotePad,
    noteType: 'text',
    tags: ['imported'],
    pinned: false,
  }).save();

  await NotepadModel.findOneAndUpdate({ userId }, { contentNotePad: '' }).exec();
};

export const getAllNotes = async (userId: string): Promise<NoteSummary[]> => {
  try {
    await migrateLegacyNotepad(userId);
    const notes = await PersonalNote.find({ userId })
      .sort({ pinned: -1, updatedAt: -1 })
      .lean()
      .exec();
    // List payload excludes the (potentially large) drawing stroke data;
    // clients fetch the full note by id when opening it.
    return notes.map(({ drawing, ...rest }) => ({
      ...(rest as unknown as Omit<INotes, 'drawing'>),
      hasDrawing:
        Array.isArray(drawing?.elements) && drawing.elements.length > 0,
      strokeCount: Array.isArray(drawing?.elements)
        ? drawing.elements.length
        : 0,
    }));
  } catch (error) {
    throw new Error('Failed to fetch notes');
  }
};

export const getNoteById = async (
  userId: string,
  noteId: string,
): Promise<INotes | null> => {
  try {
    return await PersonalNote.findOne({ _id: noteId, userId }).exec();
  } catch (error) {
    throw new Error('Failed to fetch note');
  }
};

export const createNote = async (noteData: Partial<INotes>): Promise<INotes> => {
  try {
    const note = new PersonalNote({
      ...noteData,
      noteType: deriveNoteType(noteData),
    });
    return await note.save();
  } catch (error) {
    throw new Error('Failed to create note');
  }
};

export const updateNote = async (
  userId: string,
  noteId: string,
  updateData: Partial<INotes>,
): Promise<INotes | null> => {
  try {
    const update: Record<string, unknown> = { ...updateData };
    if (update.content !== undefined || update.drawing !== undefined) {
      const current = await PersonalNote.findOne({ _id: noteId, userId })
        .select('content drawing')
        .lean()
        .exec();
      if (!current) return null;
      update.noteType = deriveNoteType({
        content:
          update.content !== undefined
            ? (update.content as string)
            : current.content,
        drawing:
          update.drawing !== undefined
            ? (update.drawing as INotes['drawing'])
            : current.drawing,
      });
    }
    return await PersonalNote.findOneAndUpdate(
      { _id: noteId, userId },
      { $set: update },
      { new: true, runValidators: true },
    ).exec();
  } catch (error) {
    throw new Error('Failed to update note');
  }
};

export const deleteNote = async (
  userId: string,
  noteId: string,
): Promise<INotes | null> => {
  try {
    return await PersonalNote.findOneAndDelete({ _id: noteId, userId }).exec();
  } catch (error) {
    throw new Error('Failed to delete note');
  }
};
