import { ISkill } from './skills.interface';
import Skill from './skills.model';

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Legacy records have no `section`: derive it from the old category value. */
const normalize = <T extends Partial<ISkill>>(skill: T): T => ({
  ...skill,
  section:
    skill.section ??
    (skill.category === 'plan-to-learn' ? 'up-next' : 'my-skills'),
  learningStatus: skill.learningStatus ?? 'planned',
  order: skill.order ?? 0,
});

export const createSkill = async (skillData: ISkill): Promise<ISkill> => {
  try {
    const data: ISkill = { ...skillData, skillName: skillData.skillName.trim() };
    let order = data.order;
    if (data.section === 'up-next' && order === undefined) {
      const last = await Skill.findOne({
        userID: data.userID,
        section: 'up-next',
      })
        .sort({ order: -1 })
        .lean()
        .exec();
      order = (last?.order ?? -1) + 1;
    }
    const newSkill = new Skill({ ...data, order });
    return normalize((await newSkill.save()).toObject());
  } catch (error) {
    throw new Error('Failed to create skill');
  }
};

export const getAllSkills = async (userID: string): Promise<ISkill[]> => {
  try {
    const skills = await Skill.find({ userID })
      .sort({ order: 1, createdAt: 1 })
      .lean()
      .exec();
    return skills.map(normalize);
  } catch (error) {
    throw new Error('Failed to fetch skills');
  }
};

/** Case-insensitive same-name lookup for the user (optionally excluding one skill). */
export const findSkillByName = async (
  userID: string,
  skillName: string,
  excludeId?: string,
): Promise<ISkill | null> => {
  const query: Record<string, unknown> = {
    userID,
    skillName: new RegExp(`^${escapeRegExp(skillName.trim())}$`, 'i'),
  };
  if (excludeId) query._id = { $ne: excludeId };
  return Skill.findOne(query).lean().exec();
};

export const updateSkill = async (
  userID: string,
  skillId: string,
  updateData: Partial<ISkill>,
): Promise<ISkill | null> => {
  try {
    const updated = await Skill.findOneAndUpdate(
      { _id: skillId, userID },
      { $set: updateData },
      { new: true, runValidators: true },
    )
      .lean()
      .exec();
    return updated ? normalize(updated) : null;
  } catch (error) {
    throw new Error('Failed to update skill');
  }
};

export const deleteSkill = async (
  userID: string,
  skillId: string,
): Promise<ISkill | null> => {
  try {
    return await Skill.findOneAndDelete({ _id: skillId, userID }).exec();
  } catch (error) {
    throw new Error('Failed to delete skill');
  }
};

/** Persist the manually chosen learning sequence (drag & drop order). */
export const reorderSkills = async (
  userID: string,
  orderedIds: string[],
): Promise<void> => {
  try {
    const ops = orderedIds.map((id, index) => ({
      updateOne: {
        filter: { _id: id, userID },
        update: { $set: { order: index } },
      },
    }));
    if (ops.length) await Skill.bulkWrite(ops).catch(() => {
      throw new Error('Failed to reorder skills');
    });
  } catch (error) {
    throw new Error('Failed to reorder skills');
  }
};
