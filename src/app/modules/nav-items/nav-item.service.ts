import { INavItems } from './nav-item.interface';
import { NavItem } from './nav-item.modal';
import { User } from '../user/user.model';

/**
 * Feature nav rows provisioned for every user (Settings-managed like all
 * other nav items). Their `isShow` is the single source of truth for
 * sidebar visibility and feature access gating.
 */
export const FEATURE_NAV_ITEMS = [
  {
    name: 'Focus & Wellness',
    icon: 'mdi:timer-sand',
    href: '/focus',
    group: 'Wellness',
  },
  {
    name: 'Salah Tracker',
    icon: 'mdi:mosque',
    href: '/salah-tracker',
    group: 'Wellness',
  },
] as const;

/** Idempotently insert missing feature rows for a user (existing users). */
export const ensureFeatureNavItems = async (
  userId: string,
): Promise<void> => {
  const existing = await NavItem.find({ userId }).select('id href').lean();
  const existingHrefs = new Set(existing.map((i) => i.href));
  const missing = FEATURE_NAV_ITEMS.filter((f) => !existingHrefs.has(f.href));
  if (missing.length === 0) return;

  let nextId =
    existing.reduce((max, i) => {
      const n = Number(i.id);
      return Number.isFinite(n) && n > max ? n : max;
    }, 0) + 1;

  // Preserve a previously-disabled Salah preference stored on the User doc.
  let salahInitiallyShown = true;
  if (missing.some((f) => f.href === '/salah-tracker')) {
    const user = await User.findById(userId)
      .select('salahTrackerEnabled')
      .lean();
    salahInitiallyShown = user?.salahTrackerEnabled !== false;
  }

  for (const feature of missing) {
    await NavItem.create({
      id: String(nextId++),
      name: feature.name,
      icon: feature.icon,
      href: feature.href,
      group: feature.group,
      status: 'on',
      isShow:
        feature.href === '/salah-tracker' ? salahInitiallyShown : true,
      userId,
    });
  }
};

// Get all nav items for a specific user
export const getNavItemsByUserID = async (
  userId: string,
): Promise<INavItems[]> => {
  try {
    await ensureFeatureNavItems(userId);
    const navItems = await NavItem.find({ userId });
    return navItems.sort((a, b) => Number(a.id) - Number(b.id)); // Sort by id if needed
  } catch (error) {
    throw new Error('Failed to fetch navigation items for the user');
  }
};

// Update a nav item by ID
export const updateNavItemByID = async (
  userId: string,
  navItemId: string,
  updateData: Partial<INavItems>,
): Promise<INavItems | null> => {
  return await NavItem.findOneAndUpdate(
    { userId, id: navItemId }, // Match both userId from token and navItemId from URL
    updateData,
    {
      new: true, // Return the updated document
      runValidators: true, // Run schema validation
    },
  );
};

//Toggle show and hide
export const toggleItemShowStatus = async (
  userId: string,
  navItemId: string,
): Promise<INavItems | null> => {
  // Find the nav item by userId and navItemId
  const data = await NavItem.findOne({ userId, id: navItemId });

  if (data) {
    data.isShow = !data.isShow; // Toggle the 'isShow' status
    await data.save(); // Save the updated data
  }

  return data;
};
