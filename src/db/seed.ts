/**
 * Rafftar Auth Server — Seed Script
 *
 * Seeds immutable catalog data:
 *   - modules (feature areas)
 *   - actions (permission verbs)
 *   - system roles (org_owner, org_admin, dept_manager, staff, read_only)
 *
 * Run: npx ts-node -r tsconfig-paths/register src/db/seed.ts
 *
 * Safe to re-run — uses upsert (onConflictDoNothing).
 */

import 'dotenv/config';
import { db } from './index';
import { modules, actions, roles } from './schema';
import { MODULE_KEYS } from './schema/rbac/modules';
import { ACTION_KEYS } from './schema/rbac/actions';
import { SYSTEM_ROLE_KEYS, ROLE_LEVELS } from './schema/rbac/roles';
import { logger } from '@utils/logger';

async function seed(): Promise<void> {
  logger.info('Starting seed...');

  // ── 1. Modules ──────────────────────────────────────────────────────────────
  const moduleSeeds = [
    { key: MODULE_KEYS.RFQ,         name: 'RFQ Management',       group: 'operations',   sortOrder: 1 },
    { key: MODULE_KEYS.ORDERS,      name: 'Order Management',      group: 'operations',   sortOrder: 2 },
    { key: MODULE_KEYS.CATALOG,     name: 'Product Catalog',       group: 'catalog',      sortOrder: 3 },
    { key: MODULE_KEYS.AUCTION,     name: 'Auction',               group: 'operations',   sortOrder: 4 },
    { key: MODULE_KEYS.WAREHOUSE,   name: 'Warehouse',             group: 'operations',   sortOrder: 5 },
    { key: MODULE_KEYS.KYC,         name: 'KYC & Compliance',      group: 'onboarding',   sortOrder: 6 },
    { key: MODULE_KEYS.ONBOARDING,  name: 'Onboarding',            group: 'onboarding',   sortOrder: 7 },
    { key: MODULE_KEYS.FINANCE,     name: 'Finance',               group: 'finance',      sortOrder: 8 },
    { key: MODULE_KEYS.REPORTS,     name: 'Reports & Analytics',   group: 'admin',        sortOrder: 9 },
    { key: MODULE_KEYS.RBAC,        name: 'Roles & Permissions',   group: 'admin',        sortOrder: 10 },
  ];

  await db.insert(modules).values(moduleSeeds).onConflictDoNothing({ target: modules.key });
  logger.info(`Seeded ${moduleSeeds.length} modules`);

  // ── 2. Actions ──────────────────────────────────────────────────────────────
  const actionSeeds = [
    { key: ACTION_KEYS.READ,    name: 'Read' },
    { key: ACTION_KEYS.WRITE,   name: 'Write' },
    { key: ACTION_KEYS.DELETE,  name: 'Delete' },
    { key: ACTION_KEYS.APPROVE, name: 'Approve' },
    { key: ACTION_KEYS.BID,     name: 'Bid' },
    { key: ACTION_KEYS.AWARD,   name: 'Award' },
    { key: ACTION_KEYS.INVITE,  name: 'Invite' },
    { key: ACTION_KEYS.EXPORT,  name: 'Export' },
  ];

  await db.insert(actions).values(actionSeeds).onConflictDoNothing({ target: actions.key });
  logger.info(`Seeded ${actionSeeds.length} actions`);

  // ── 3. System roles (global — organizationId = null) ────────────────────────
  const systemRoleSeeds = [
    {
      key: SYSTEM_ROLE_KEYS.SUPER_ADMIN,
      name: 'Super Admin',
      description: 'Platform-level super admin. Can do everything.',
      type: 'system' as const,
      level: ROLE_LEVELS.SUPER_ADMIN,
    },
    {
      key: SYSTEM_ROLE_KEYS.ORG_OWNER,
      name: 'Organization Owner',
      description: 'Owns and manages the entire organization.',
      type: 'system' as const,
      level: ROLE_LEVELS.ADMIN,
    },
    {
      key: SYSTEM_ROLE_KEYS.ORG_ADMIN,
      name: 'Organization Admin',
      description: 'Manages org settings, members, and RBAC.',
      type: 'system' as const,
      level: ROLE_LEVELS.ADMIN + 5,
    },
    {
      key: SYSTEM_ROLE_KEYS.DEPT_MANAGER,
      name: 'Department Manager',
      description: 'Manages a single department scope.',
      type: 'system' as const,
      level: ROLE_LEVELS.DEPT_LEAD,
    },
    {
      key: SYSTEM_ROLE_KEYS.STAFF,
      name: 'Staff',
      description: 'Standard staff member with basic access.',
      type: 'system' as const,
      level: ROLE_LEVELS.CUSTOM,
    },
    {
      key: SYSTEM_ROLE_KEYS.READ_ONLY,
      name: 'Read Only',
      description: 'Can view everything but cannot modify.',
      type: 'system' as const,
      level: ROLE_LEVELS.READ_ONLY,
    },
    {
      key: SYSTEM_ROLE_KEYS.WAREHOUSE_MANAGER,
      name: 'Warehouse Manager',
      description: 'Manages warehouse operations, staff, and inventory.',
      type: 'system' as const,
      level: ROLE_LEVELS.WAREHOUSE_MANAGER,
    },
    {
      key: SYSTEM_ROLE_KEYS.WAREHOUSE_OPERATOR,
      name: 'Warehouse Operator',
      description: 'Executes warehouse tasks: GRNs, putaway, picking, issues.',
      type: 'system' as const,
      level: ROLE_LEVELS.WAREHOUSE_OPERATOR,
    },
    {
      key: SYSTEM_ROLE_KEYS.WAREHOUSE_VIEWER,
      name: 'Warehouse Viewer',
      description: 'Read-only access to warehouse data and reports.',
      type: 'system' as const,
      level: ROLE_LEVELS.WAREHOUSE_VIEWER,
    },
  ];

  // Use upsert on (organizationId, key) composite — organizationId is null for system roles
  for (const roleData of systemRoleSeeds) {
    await db.insert(roles).values(roleData).onConflictDoNothing();
  }
  logger.info(`Seeded ${systemRoleSeeds.length} system roles`);

  logger.info('Seed complete ✓');
  process.exit(0);
}

seed().catch((err) => {
  logger.error('Seed failed', { error: err.message });
  process.exit(1);
});
