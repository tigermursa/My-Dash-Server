import bcryptjs from 'bcryptjs';
import { User } from '../user/user.model';
import { NavItem } from '../nav-items/nav-item.modal';
import { generateDefaultNavItems } from '../../data/defaultNavItems';
import NotepadModel from '../notepad/notepad.model';
import TasksModel from '../plan/plan.model';
import PersonalNoteModel from '../notes/notes.model';
import {
  defaultContentIdea,
  defaultContentNotePad,
} from '../../data/defaultNotepadData';

/**
 * Creates default NavItems, Notepad, and TasksModel for a newly created user.
 */
export async function provisionUserDefaults(userId: string): Promise<void> {
  const existingNav = await NavItem.findOne({ userId });
  if (!existingNav) {
    const defaultNavItems = generateDefaultNavItems(userId);
    await NavItem.insertMany(defaultNavItems);
  }

  const existingNotepad = await NotepadModel.findOne({ userId });
  if (!existingNotepad) {
    await NotepadModel.create({
      userId,
      contentNotePad: defaultContentNotePad,
      contentIdea: defaultContentIdea,
    });
  }

  const existingTasks = await TasksModel.findOne({ userID: userId });
  if (!existingTasks) {
    await TasksModel.create([
      {
        userID: userId,
        tasks: [],
      },
    ]);
  }
}

/**
 * Idempotent startup bootstrap:
 * 1. Backfills legacy users missing role/status as approved 'user' (non-destructive).
 * 2. Promotes the single existing account matching ADMIN_EMAIL if no admin exists yet.
 * 3. Provisions the public demo account if it does not exist yet.
 */
export async function bootstrapAuth(): Promise<void> {
  // 1. Safe non-destructive migration for legacy user documents
  await User.updateMany(
    { role: { $exists: false } },
    { $set: { role: 'user' } },
  );
  await User.updateMany(
    { status: { $exists: false } },
    { $set: { status: 'approved' } },
  );
  await User.updateMany(
    { tokenVersion: { $exists: false } },
    { $set: { tokenVersion: 0 } },
  );

  // 2. One-time safe admin bootstrap for existing personal account
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (adminEmail) {
    const existingAdmin = await User.findOne({
      role: 'admin',
      isDeleted: { $ne: true },
    });

    if (!existingAdmin) {
      const candidate = await User.findOne({
        email: adminEmail,
        isDeleted: { $ne: true },
      });

      if (candidate) {
        candidate.role = 'admin';
        candidate.status = 'approved';
        candidate.approvedAt = candidate.approvedAt || new Date();
        await candidate.save();
        console.log(`Admin account bootstrapped for ${adminEmail}`);
      } else {
        console.warn(
          `ADMIN_EMAIL (${adminEmail}) does not match any existing account yet. Register and verify it first, or check ADMIN_EMAIL.`,
        );
      }
    }
  }

  // 3. Idempotent Demo Account Provisioning
  const demoEmail = (process.env.DEMO_EMAIL || 'test-dash@gmail.com')
    .trim()
    .toLowerCase();
  const demoPassword = process.env.DEMO_PASSWORD; // no hardcoded fallback — demo is only provisioned when configured

  if (demoEmail && demoPassword) {
    const existingDemo = await User.findOne({ email: demoEmail });
    if (!existingDemo) {
      const hashedPassword = bcryptjs.hashSync(demoPassword, 10);
      const demoUser = await User.create({
        username: 'Demo User',
        email: demoEmail,
        password: hashedPassword,
        role: 'demo',
        status: 'approved',
        approvedAt: new Date(),
        tokenVersion: 0,
      });
      await provisionUserDefaults(demoUser._id.toString());
      console.log(`Demo account provisioned for ${demoEmail}`);
    } else {
      // Ensure role/status are valid without resetting password or deleting data
      let updated = false;
      if (existingDemo.role !== 'demo') {
        existingDemo.role = 'demo';
        updated = true;
      }
      if (existingDemo.status !== 'approved') {
        existingDemo.status = 'approved';
        updated = true;
      }
      if (updated) {
        await existingDemo.save();
      }
      await provisionUserDefaults(existingDemo._id.toString());
    }
  }

  // 4. Mark the designated demo account (server-side identity only).
  // Runs regardless of DEMO_PASSWORD so an externally created/approved demo
  // account (e.g. demo@gmail.com) gets the isDemo flag + synced limit
  // counters. Never grants admin; a demo account found with an admin role
  // is reported loudly and left unchanged for a human decision.
  const designatedDemoEmail = (
    process.env.DEMO_EMAIL || 'demo@gmail.com'
  )
    .trim()
    .toLowerCase();
  const designated = await User.findOne({
    email: designatedDemoEmail,
    isDeleted: { $ne: true },
  });
  if (designated) {
    const uid = designated._id.toString();
    if (designated.role === 'admin') {
      console.warn(
        `SECURITY: designated demo account ${designatedDemoEmail} has the admin role. ` +
          'Demo write restrictions still apply, but remove the admin role manually if unintended.',
      );
    }
    const tasksDoc = await TasksModel.findOne({ userID: uid }).lean();
    const activeTodos =
      tasksDoc?.tasks.filter((t) => t.title === 'todo' && !t.isCompleted)
        .length ?? 0;
    const personalCount = await PersonalNoteModel.countDocuments({
      userId: uid,
    });
    const notepadDoc = await NotepadModel.findOne({ userId: uid }).lean();
    const legacyContent = notepadDoc?.contentNotePad?.trim() ?? '';
    const hasLegacyNote =
      legacyContent.length > 0 &&
      legacyContent !== defaultContentNotePad.trim();
    designated.isDemo = true;
    designated.demoTodoCount = activeTodos;
    designated.demoNoteSlot = personalCount > 0 || hasLegacyNote;
    await designated.save();
  }
}
