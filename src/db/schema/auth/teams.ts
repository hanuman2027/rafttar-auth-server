import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  boolean,
  timestamp,
  index,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { organizations } from './organizations';
import { users } from './users';

// ── Enums ──────────────────────────────────────────────────────────────────────

// functional  = permanent team within a department (e.g. "Accounts Payable Team")
// project     = temporary team for a specific deliverable (dissolves when done)
// cross_dept  = spans multiple departments (department_id will be NULL)
export const teamTypeEnum = pgEnum('team_type', [
  'functional',
  'project',
  'cross_dept',
]);

// lead     = team lead (mirrors teams.lead_user_id, also in junction for RBAC queries)
// member   = active participant
// observer = read-only watcher, cannot take actions
export const teamMemberRoleInTeamEnum = pgEnum('team_member_role_in_team', [
  'lead',
  'member',
  'observer',
]);

// ── teams ──────────────────────────────────────────────────────────────────────
//
// Cross-functional operational groups within an org.
// DIFFERENT from departments — departments are structural (org chart),
// teams are operational (who works together on what).
//
// Examples:
//   "RFQ Review Team"      → functional, scoped to Procurement dept
//   "Mumbai Warehouse Ops" → functional, scoped to Warehouse dept
//   "Q3 Audit Team"        → project, temporary, cross_dept
//
// Teams exist in ALL org types (seller orgs, buyer orgs, internal orgs).
//
// IMPORTANT: Teams have ZERO effect on RBAC permissions.
// Teams are for grouping, notifications, and assignment routing only.
// Permissions come exclusively from roles via user_roles.
//
// Do NOT confuse with supplier_team_members — that table lives in the Supplier
// Service and is for supplier staff with access to supplier business accounts.

export const teams = pgTable(
  'teams',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuid_generate_v4()`),

    // Teams are fully org-scoped.
    organization_id: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),

    name: varchar('name', { length: 255 }).notNull(),

    description: text('description'),

    // functional | project | cross_dept
    team_type: teamTypeEnum('team_type').notNull(),

    // Primary department this team belongs to.
    // NULL for cross_dept teams that span multiple departments.
    // FK enforced at migration level (departments.ts and teams.ts are peers
    // in the auth schema; avoiding cross-import here keeps the graph flat).
    department_id: uuid('department_id'),

    // Team lead. NULL if no lead assigned yet.
    lead_user_id: uuid('lead_user_id').references(() => users.id),

    // Inactive teams are hidden in the UI but members are not removed.
    is_active: boolean('is_active').notNull().default(true),

    // Audit: who created this team.
    created_by_user_id: uuid('created_by_user_id')
      .notNull()
      .references(() => users.id),

    created_at: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow(),
  },
  (table) => ({
    orgIdIdx: index('teams_org_id_idx').on(table.organization_id),
    deptIdIdx: index('teams_dept_id_idx').on(table.department_id),
    teamTypeIdx: index('teams_team_type_idx').on(table.team_type),
    isActiveIdx: index('teams_is_active_idx').on(table.is_active),
  }),
);

// ── team_members_junction ──────────────────────────────────────────────────────
//
// Many-to-many: users ↔ teams.
// Every member MUST have a real users row — they need JWT auth to access dashboards.
//
// Soft removal via removed_at (NULL = still in team).
// Historical membership is preserved for audit.
//
// role_in_team here is NOT a RBAC role — it is the member's function within the team
// (lead/member/observer). It is informational and has no permission implications.

export const teamMembersJunction = pgTable(
  'team_members_junction',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuid_generate_v4()`),

    team_id: uuid('team_id')
      .notNull()
      .references(() => teams.id),

    // The actual user account. MUST be a real users row.
    user_id: uuid('user_id')
      .notNull()
      .references(() => users.id),

    // lead | member | observer
    // lead mirrors teams.lead_user_id — kept here so queries can check team
    // role without joining the teams table.
    role_in_team: teamMemberRoleInTeamEnum('role_in_team').notNull(),

    // Who added this member.
    added_by_user_id: uuid('added_by_user_id')
      .notNull()
      .references(() => users.id),

    added_at: timestamp('added_at', { withTimezone: true })
      .notNull()
      .defaultNow(),

    // Soft removal. NULL = still in team. Set = removed from team.
    removed_at: timestamp('removed_at', { withTimezone: true }),
  },
  (table) => ({
    teamIdIdx: index('team_members_junction_team_id_idx').on(table.team_id),
    userIdIdx: index('team_members_junction_user_id_idx').on(table.user_id),
    // Fast lookup: "is user X still active in team Y?"
    activeTeamMemberIdx: index('team_members_junction_active_idx').on(
      table.team_id,
      table.user_id,
      table.removed_at,
    ),
  }),
);
