import { Document } from 'mongoose';

/** Editable drawing stored as vector elements (not raster images). */
export type DrawingElement =
  | { type: 'stroke'; color: string; width: number; erase?: boolean; points: [number, number][] }
  | { type: 'line' | 'rect' | 'circle' | 'arrow'; color: string; width: number; x1: number; y1: number; x2: number; y2: number }
  | { type: 'text'; color: string; width: number; x: number; y: number; text: string };

export interface DrawingData {
  version: 1;
  elements: DrawingElement[];
}

export type NoteType = 'text' | 'drawing' | 'mixed';

export interface INotes extends Document {
  userId: string;
  title: string;
  description?: string;
  /** Rich-text HTML from the editor (same representation as legacy notepad). */
  content?: string;
  drawing?: DrawingData;
  noteType: NoteType;
  pinned?: boolean;
  tags?: string[];
}

export interface NoteSummary extends Omit<INotes, 'drawing'> {
  hasDrawing: boolean;
  strokeCount: number;
}
