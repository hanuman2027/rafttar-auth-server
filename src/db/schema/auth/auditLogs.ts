import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  jsonb,
  index,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { organizations } from './organizations';

// ── audit_logs ─────────────────────────────────────────────────────────────────
//
// Append-only audit trail. NEVER update or delete rows.
// Write via auditLog.service.ts append() only — no direct DB writes.
//
// Action naming convention: "resource.verb"
//   auth:  "user.login" | "user.logout" | "user.register" | "user.password_reset"
//          "otp.sent" | "otp.verified" | "otp.failed"
//          "session.revoked" | "token.refreshed"
//   org:   "org.created" | "org.suspended" | "org.closed"
//          "invitation.sent" | "invitation.accepted"
//   rbac:  "role.created" | "role.assigned" | "role.revoked"
//          "permission.upserted" | "module.enabled" | "module.disabled"
//   dept:  "department.created" | "department.reparented" | "department.archived"
//   team:  "team.created" | "team.member_added" | "team.member_removed"
//
// Compliance requirement: retain for minimum 7 years (B2B finance platform).
// Use a time-series partition or TimescaleDB extension for tables > 100M rows.

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuid_generate_v4()`),

    // ── Actor ────────────────────────────────────────────────────────────────
    // NULL for system-initiated actions (scheduled jobs, auto-expiry, etc.)
    actor_user_id: uuid('actor_user_id'),

    // Raw IP. Store v4 and v6 — VARCHAR(45) fits both.
    actor_ip: varchar('actor_ip', { length: 45 }),

    actor_user_agent: text('actor_user_agent'),

    // ── Organization context ─────────────────────────────────────────────────
    // NULL for platform-level actions (e.g. super admin creating a new org).
    organization_id: uuid('organization_id').references(() => organizations.id),

    // ── What happened ────────────────────────────────────────────────────────
    // e.g. "role.assigned", "user.login", "module.disabled"
    action: varchar('action', { length: 100 }).notNull(),

    // Resource type being acted on: "user" | "role" | "permission" | "org"
    // | "department" | "team" | "invitation" | "session" | "module" | "otp"
    resource_type: varchar('resource_type', { length: 64 }),

    // UUID of the specific entity being acted on.
    resource_id: uuid('resource_id'),

    // ── State snapshots ──────────────────────────────────────────────────────
    // Snapshot before the action. NULL for creates.
    // Strip sensitive fields before storing (passwords, tokens, hashes).
    before_data: jsonb('before_data'),

    // Snapshot after the action. NULL for deletes.
    after_data: jsonb('after_data'),

    // Extra structured context (e.g. { platform: 'seller', reason: 'contract_ended' })
    metadata: jsonb('metadata'),

    // ── Outcome ──────────────────────────────────────────────────────────────
    // "success" | "failure"
    status: varchar('status', { length: 20 }).notNull().default('success'),

    // Populated when status = "failure"
    error_message: text('error_message'),

    // ── Timestamp ────────────────────────────────────────────────────────────
    // Immutable — set once at insert. Never updated.
    created_at: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => ({
    actorIdx: index('audit_logs_actor_idx').on(table.actor_user_id),
    orgIdx: index('audit_logs_org_idx').on(table.organization_id),
    actionIdx: index('audit_logs_action_idx').on(table.action),
    resourceIdx: index('audit_logs_resource_idx').on(
      table.resource_type,
      table.resource_id,
    ),
    // Most queries are time-bounded (last 30 days, last year) — index is critical.
    createdAtIdx: index('audit_logs_created_at_idx').on(table.created_at),
  }),
);
