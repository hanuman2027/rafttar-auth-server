import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  integer,
  timestamp,
  index,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { organizations } from './organizations';

// ── Enum ───────────────────────────────────────────────────────────────────────

export const departmentStatusEnum = pgEnum('dept_status', [
  'active',
  'archived', // archived departments are hidden but data is preserved
]);

// ── departments ────────────────────────────────────────────────────────────────
//
// Hierarchical structural org units. Exist in ALL org types (seller, buyer, internal).
// Departments are STRUCTURAL — they define the org chart.
// Teams (see teams.ts) are OPERATIONAL — cross-functional working groups.
//
// Hierarchy is built via:
//   parent_department_id  → immediate parent (NULL = root)
//   path                  → materialized path e.g. "/root-id/child-id/grandchild-id"
//   level                 → depth (0 = root)
//
// Materialized path enables efficient subtree queries without recursive CTEs:
//   WHERE path LIKE '/root-id/%'   → all descendants of root
//   Updated by department.service whenever a department is re-parented.
//
// Gate 4 (dept-scope check in requirePermission):
//   If role is dept-scoped → check user_roles.department_id covers the requested dept.
//   Coverage is HIERARCHICAL: a role scoped to dept X covers X AND all X's descendants.
//   Check: resourceDept.path.startsWith(roleDept.path + '/') OR exact match.
//   A Finance Manager role scoped to Finance covers Accounts Payable (sub-dept).

export const departments = pgTable(
  'departments',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuid_generate_v4()`),

    // Departments are fully org-scoped — you NEVER see another org's departments.
    organization_id: uuid('organization_id')
      .notNull()
      .references(() => organizations.id),

    // NULL = root/top-level department. Enables infinite hierarchy depth.
    // Self-referential FK — enforced at migration level (not via .references() to avoid
    // column-not-yet-declared issues in certain Drizzle versions).
    parent_department_id: uuid('parent_department_id'),

    // e.g. "Procurement", "Finance", "Quality Control"
    name: varchar('name', { length: 255 }).notNull(),

    // Department head. NULL if no head assigned yet.
    // No .references(users) — departments.ts is imported by rbac/roles.ts which is
    // imported by rbac.service.ts. Keeping departments.ts free of the users import
    // avoids a 3-level circular chain. FK enforced at migration level.
    // IMPORTANT: being head_user_id grants ZERO automatic permissions.
    // Head must still have an explicit role assignment like everyone else.
    head_user_id: uuid('head_user_id'),

    status: departmentStatusEnum('status').notNull().default('active'),

    // Materialized path e.g. "/root-id/child-id/grandchild-id".
    // NOT NULL — always set on insert. Root dept path = "/<own-id>".
    // Service MUST generate UUID client-side first, then build path, then insert
    // (can't rely on DB-generated default for this field).
    path: text('path').notNull(),

    // Depth level. 0 = root. Used for hierarchy display and scope checking.
    // Updated automatically by reparent operation along with path.
    level: integer('level').notNull().default(0),

    created_at: timestamp('created_at', { withTimezone: true }).defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).defaultNow(),
    // Soft delete — dept data preserved for audit even after deletion.
    // Do NOT hard delete: roles and user_roles may reference this dept.
    deleted_at: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => ({
    orgIdIdx: index('departments_org_id_idx').on(table.organization_id),
    parentIdIdx: index('departments_parent_id_idx').on(table.parent_department_id),
    statusIdx: index('departments_status_idx').on(table.status),
    // Prefix index on path enables fast subtree queries: WHERE path LIKE '/id/%'
    pathIdx: index('departments_path_idx').on(table.path),
    levelIdx: index('departments_level_idx').on(table.level),
  }),
);
