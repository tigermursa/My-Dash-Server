import { Types } from 'mongoose';
import { IUser } from './user.interface';
import { User } from './user.model';
import { ISkill } from '../skills/skills.interface';

export const getUserByID = async (
  id: Types.ObjectId,
): Promise<IUser | null> => {
  return await User.findOne({ _id: id }).select('-password');
};

export const deleteUserByID = async (
  id: Types.ObjectId,
): Promise<IUser | null> => {
  return await User.findOneAndDelete({ _id: id });
};

export const updateUserByID = async (
  id: Types.ObjectId,
  updateData: Partial<IUser>,
): Promise<IUser | null> => {
  return await User.findOneAndUpdate({ _id: id }, updateData, {
    new: true,
    runValidators: true,
  }).select('-password');
};

/** Self-service profile update (name/photo only — callers must not pass email). */
export const updateOwnProfile = async (
  id: Types.ObjectId,
  updateData: Partial<Pick<IUser, 'username' | 'profileImage' | 'profileImagePublicId'>>,
): Promise<IUser | null> => {
  return await User.findOneAndUpdate({ _id: id }, updateData, {
    new: true,
    runValidators: true,
  }).select('-password');
};

/** Full user incl. password hash (server-side credential checks only). */
export const getUserWithPassword = async (
  id: Types.ObjectId,
): Promise<IUser | null> => {
  return await User.findOne({ _id: id });
};

/** Store a new password hash and bump tokenVersion (revokes other sessions). */
export const setUserPassword = async (
  id: Types.ObjectId,
  hashedPassword: string,
): Promise<IUser | null> => {
  return await User.findOneAndUpdate(
    { _id: id },
    { $set: { password: hashedPassword }, $inc: { tokenVersion: 1 } },
    { new: true },
  ).select('-password');
};

export const toggleUserDeleteStatus = async (
  id: Types.ObjectId,
): Promise<IUser | null> => {
  const user = await User.findOne({ _id: id });
  if (user) {
    user.isDeleted = !user.isDeleted;
    await user.save();
  }
  return user;
};

export const getDeletedUsers = async (): Promise<IUser[]> => {
  return await User.find({ isDeleted: true }).select('-password');
};

export function getAllSkills(userID: any) {
  throw new Error('Function not implemented.');
}

export function createSkill(skillData: ISkill) {
  throw new Error('Function not implemented.');
}

export function updateSkill(
  userID: any,
  id: string,
  updateData: Partial<import('../skills/skills.interface').ISkill>,
) {
  throw new Error('Function not implemented.');
}

export function deleteSkill(userID: any, id: string) {
  throw new Error('Function not implemented.');
}
