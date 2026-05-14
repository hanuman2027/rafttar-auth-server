/**
 * Seeds platform admin user + Rafftar Internal org.
 * Safe to re-run — skips if admin@rafftar.com already exists.
 *
 * Run: npm run db:seed:admin
 */

import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { eq, and, isNull } from 'drizzle-orm';
import { db } from './index';
import { organizations, users, userRoles, roles } from './schema';
import { SYSTEM_ROLE_KEYS } from './schema/rbac/roles';
import { logger } from '@utils/logger';

const ADMIN_EMAIL = 'admin@rafftar.com';
// Change immediately after first login.
const ADMIN_DEFAULT_PASSWORD = 'Rafftar@Admin123';

async function seedAdmin(): Promise<void> {
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, ADMIN_EMAIL))
    .limit(1);

  if (existing) {
    logger.info('Platform admin already exists — nothing to do');
    process.exit(0);
  }

  const [internalOrg] = await db
    .insert(organizations)
    .values({
      name: 'Rafftar Internal',
      orgType: 'internal',
      source: 'admin_created',
      status: 'active',
    })
    .returning();

  const passwordHash = await bcrypt.hash(ADMIN_DEFAULT_PASSWORD, 12);

  const [adminUser] = await db
    .insert(users)
    .values({
      email: ADMIN_EMAIL,
      passwordHash,
      fullName: 'Rafftar Admin',
      organizationId: internalOrg.id,
      isPlatformAdmin: true,
      hasBuyerAccess: false,
      hasSellerAccess: false,
      accountCreationMethod: 'admin_created',
      status: 'active',
      isEmailVerified: true,
      isActive: true,
    })
    .returning();

  await db
    .update(organizations)
    .set({ ownerUserId: adminUser.id })
    .where(eq(organizations.id, internalOrg.id));

  const [superAdminRole] = await db
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.key, SYSTEM_ROLE_KEYS.SUPER_ADMIN), isNull(roles.organizationId)))
    .limit(1);

  if (superAdminRole) {
    await db
      .insert(userRoles)
      .values({ userId: adminUser.id, roleId: superAdminRole.id })
      .onConflictDoNothing();
  }

  logger.info('Platform admin seeded', { userId: adminUser.id, orgId: internalOrg.id });
  logger.warn('CHANGE DEFAULT PASSWORD — admin@rafftar.com / Rafftar@Admin123');
  process.exit(0);
}

seedAdmin().catch((err) => {
  logger.error('Admin seed failed', { error: err.message });
  process.exit(1);
});
