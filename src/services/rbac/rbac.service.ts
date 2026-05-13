import { db } from '@db/index';
import { permissions, modules, actions, userRoles, roles, organizationModules, users, departments } from '@db/schema';
import { eq, and, isNull, gt, inArray, or } from 'drizzle-orm';
import { AppError } from '@apptypes/index';
import { logger } from '@utils/logger';

export interface PermissionCheckInput {
  userId: string;
  orgId: string | null;
  isPlatformAdmin: boolean;
  moduleKey: string;
  actionKey: string;
  // Gate 4: target resource department (optional)
  resourceDepartmentId?: string;
  // Gate 5: target user ID (for manage-up prevention)
  targetUserId?: string;
}

export interface PermissionCheckResult {
  allowed: boolean;
  reason?: string;
  gate?: number; // which gate denied (for debugging)
}

export class RbacService {
  /**
   * Full 5-gate permission check:
   *
   * Gate 1 — Is user authenticated and active? (caller already validates this via auth.middleware)
   * Gate 2 — Does any of the user's roles grant (module, action)?
   * Gate 3 — Is module enabled for the user's org?
   * Gate 4 — If role is dept-scoped, is the target resource in that dept?
   * Gate 5 — Is actor's role level ≤ target user's role level? (manage-up prevention)
   *
   * Platform super admins (isPlatformAdmin = true) short-circuit ALL gates.
   */
  async check(input: PermissionCheckInput): Promise<PermissionCheckResult> {
    // ── Platform admin short-circuit ────────────────────────────────────────
    if (input.isPlatformAdmin) {
      return { allowed: true };
    }

    if (!input.orgId) {
      return { allowed: false, reason: 'User has no organization', gate: 1 };
    }

    const now = new Date();

    // ── Gate 2: resolve active role IDs ─────────────────────────────────────
    const activeRoleRows = await db
      .select({ roleId: userRoles.roleId, departmentId: userRoles.departmentId })
      .from(userRoles)
      .where(
        and(
          eq(userRoles.userId, input.userId),
          isNull(userRoles.deletedAt),
          or(isNull(userRoles.expiresAt), gt(userRoles.expiresAt, now))!,
        ),
      );

    if (activeRoleRows.length === 0) {
      return { allowed: false, reason: 'No active role assignments', gate: 2 };
    }

    const activeRoleIds = activeRoleRows.map((r) => r.roleId);

    // Collect all role IDs including inherited parents
    const resolvedRoleIds = await this.resolveRoleChain(activeRoleIds);

    // Gate 2: check permissions table — any role grants (module, action)?
    // Walk inheritance: explicit granted=false on a closer ancestor overrides parent grants
    const permRows = await db
      .select({
        granted: permissions.granted,
        roleId: permissions.roleId,
        roleLevel: roles.level,
      })
      .from(permissions)
      .innerJoin(modules, eq(permissions.moduleId, modules.id))
      .innerJoin(actions, eq(permissions.actionId, actions.id))
      .innerJoin(roles, eq(permissions.roleId, roles.id))
      .where(
        and(
          inArray(permissions.roleId, resolvedRoleIds),
          eq(modules.key, input.moduleKey),
          eq(actions.key, input.actionKey),
        ),
      );

    if (permRows.length === 0) {
      return { allowed: false, reason: `No permission row for (${input.moduleKey}, ${input.actionKey})`, gate: 2 };
    }

    // Find lowest-level (most specific/powerful) role that has this permission
    // granted=false on a closer ancestor overrides inherited grants
    const sorted = permRows.sort((a, b) => a.roleLevel - b.roleLevel);
    const effective = sorted[0];

    if (!effective.granted) {
      return { allowed: false, reason: 'Permission explicitly denied', gate: 2 };
    }

    // ── Gate 3: module enabled for org? ─────────────────────────────────────
    const [orgModule] = await db
      .select({ id: organizationModules.id })
      .from(organizationModules)
      .innerJoin(modules, eq(organizationModules.moduleId, modules.id))
      .where(
        and(
          eq(organizationModules.organizationId, input.orgId),
          eq(modules.key, input.moduleKey),
          eq(modules.isActive, true),
          isNull(organizationModules.disabledAt),
        ),
      )
      .limit(1);

    if (!orgModule) {
      return { allowed: false, reason: `Module '${input.moduleKey}' not enabled for organization`, gate: 3 };
    }

    // ── Gate 4: dept-scoped role check (hierarchical) ────────────────────────
    //
    // Coverage is hierarchical via materialized path:
    //   A role scoped to dept X covers X itself AND all descendants of X.
    //   Check: resourceDept.path === roleDept.path   (same dept)
    //       OR resourceDept.path.startsWith(roleDept.path + '/')  (descendant)
    //
    // Example: Finance Manager scoped to "Finance" (/finance-id)
    //   ✅ Can act on "Accounts Payable" (/finance-id/ap-id) — descendant
    //   ❌ Cannot act on "Procurement" (/procurement-id) — sibling
    if (input.resourceDepartmentId) {
      const deptScopedRoles = activeRoleRows.filter((r) => r.departmentId !== null);
      if (deptScopedRoles.length > 0) {
        // Resolve resource department path
        const [resourceDept] = await db
          .select({ path: departments.path })
          .from(departments)
          .where(eq(departments.id, input.resourceDepartmentId))
          .limit(1);

        if (!resourceDept) {
          return { allowed: false, reason: 'Resource department not found', gate: 4 };
        }

        const hasAccess = await this.hasDeptAccess(deptScopedRoles, resourceDept.path);
        if (!hasAccess) {
          return {
            allowed: false,
            reason: 'Role is dept-scoped and the resource department is not covered by any of the user\'s dept-scoped roles',
            gate: 4,
          };
        }
      }
    }

    // ── Gate 5: manage-up prevention ────────────────────────────────────────
    if (input.targetUserId) {
      const actorMinLevel = await this.getMinRoleLevel(input.userId);
      const targetMinLevel = await this.getMinRoleLevel(input.targetUserId);

      if (actorMinLevel > targetMinLevel) {
        return {
          allowed: false,
          reason: `Actor role level (${actorMinLevel}) is higher than target role level (${targetMinLevel}) — cannot manage up`,
          gate: 5,
        };
      }
    }

    return { allowed: true };
  }

  // ── Gate 4 helper: check if any dept-scoped role covers the resource dept ──
  // Uses materialized path for hierarchical coverage check.
  private async hasDeptAccess(
    deptScopedRoles: Array<{ departmentId: string | null }>,
    resourceDeptPath: string,
  ): Promise<boolean> {
    const deptIds = deptScopedRoles
      .map((r) => r.departmentId)
      .filter((id): id is string => id !== null);

    if (deptIds.length === 0) return false;

    const roleDepts = await db
      .select({ path: departments.path })
      .from(departments)
      .where(inArray(departments.id, deptIds));

    return roleDepts.some(
      (d) => resourceDeptPath === d.path || resourceDeptPath.startsWith(d.path + '/'),
    );
  }

  // ── Resolve full role chain including inherited parents ────────────────────
  // Batches each BFS layer into a single inArray query instead of one query per role.
  private async resolveRoleChain(roleIds: string[]): Promise<string[]> {
    const resolved = new Set<string>(roleIds);
    let toProcess = [...roleIds];

    while (toProcess.length > 0) {
      const roleRows = await db
        .select({ id: roles.id, parentRoleId: roles.parentRoleId })
        .from(roles)
        .where(inArray(roles.id, toProcess));

      toProcess = [];
      for (const role of roleRows) {
        if (role.parentRoleId && !resolved.has(role.parentRoleId)) {
          resolved.add(role.parentRoleId);
          toProcess.push(role.parentRoleId);
        }
      }
    }

    return Array.from(resolved);
  }

  // ── Get minimum (most powerful) role level for a user ─────────────────────
  private async getMinRoleLevel(userId: string): Promise<number> {
    const now = new Date();
    const userRoleRows = await db
      .select({ level: roles.level })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(
        and(
          eq(userRoles.userId, userId),
          isNull(userRoles.deletedAt),
          or(isNull(userRoles.expiresAt), gt(userRoles.expiresAt, now))!,
        ),
      );

    if (userRoleRows.length === 0) return 999; // No roles = highest number = lowest power
    return Math.min(...userRoleRows.map((r) => r.level));
  }

  // ── Get effective permissions for a user (for UI rendering) ───────────────
  async getEffectivePermissions(userId: string, orgId: string): Promise<object[]> {
    const now = new Date();
    const activeRoleIds = await db
      .select({ roleId: userRoles.roleId })
      .from(userRoles)
      .where(
        and(
          eq(userRoles.userId, userId),
          isNull(userRoles.deletedAt),
          or(isNull(userRoles.expiresAt), gt(userRoles.expiresAt, now))!,
        ),
      )
      .then((rows) => rows.map((r) => r.roleId));

    if (activeRoleIds.length === 0) return [];

    const resolvedIds = await this.resolveRoleChain(activeRoleIds);

    return db.query.permissions.findMany({
      where: and(inArray(permissions.roleId, resolvedIds), eq(permissions.granted, true)),
      with: {
        module: { columns: { key: true, name: true, group: true } },
        action: { columns: { key: true, name: true } },
      },
    });
  }
}

export const rbacService = new RbacService();
