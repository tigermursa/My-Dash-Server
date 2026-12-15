// app/modules/mrdocs/mrdocz.controller.ts

import { RequestHandler } from 'express';
import { DocumentService } from './mrdocz.services';

/** Token-derived owner id (mounts are protected; never from body). */
const tokenUserId = (req: { user?: { _id?: { toString(): string } } }): string | undefined =>
  req.user?._id?.toString();


export const createDocumentHandler: RequestHandler = async (req, res, next) => {
  try {
    const { name, url, category } = req.body;
    const created = await DocumentService.create({ name, url, category }, tokenUserId(req));
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
};

export const getAllDocumentsHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const docs = await DocumentService.getAll(tokenUserId(req));
    res.json({ success: true, data: docs });
  } catch (err) {
    next(err);
  }
};

export const getDocumentByIdHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const doc = await DocumentService.getById(req.params.id, tokenUserId(req));
    if (!doc) {
      res.status(404).json({ success: false, message: 'Document not found' });
      return;
    }
    res.json({ success: true, data: doc });
  } catch (err) {
    next(err);
  }
};

export const updateDocumentHandler: RequestHandler = async (req, res, next) => {
  try {
    const updated = await DocumentService.updateById(req.params.id, req.body, tokenUserId(req));
    if (!updated) {
      res.status(404).json({ success: false, message: 'Document not found' });
      return;
    }
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
};

export const deleteDocumentHandler: RequestHandler = async (req, res, next) => {
  try {
    const deleted = await DocumentService.deleteById(req.params.id, tokenUserId(req));
    if (!deleted) {
      res.status(404).json({ success: false, message: 'Document not found' });
      return;
    }
    res.json({ success: true, message: 'Document deleted' });
  } catch (err) {
    next(err);
  }
};

export const softDeleteDocumentHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const success = await DocumentService.markAsDeleted(req.params.id, tokenUserId(req));
    if (!success) {
      res.status(404).json({ success: false, message: 'Document not found' });
      return;
    }
    res.json({ success: true, message: 'Document marked as deleted' });
  } catch (err) {
    next(err);
  }
};
