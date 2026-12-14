import { NextFunction, Request, Response } from 'express';
import { getMyDutySchedule } from './myDuty.service';

export const getMyDutyScheduleHandler = (
  _req: Request,
  res: Response,
  next: NextFunction,
): void => {
  try {
    const data = getMyDutySchedule();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};
