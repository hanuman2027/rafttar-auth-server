import { db } from '@db/index';
import { userRoles, roles } from '@db/schema';
import { AppError } from '@apptypes/index';
import { eq, and, isNull, gt, or } from 'drizzle-orm';
import { logger } from '@utils/logger';
import type { AssignRoleDto, ListUserRolesDto } from '@validators/rbac.validators';

export class UserRoleService {
  // ── Assign role to user ───────────────────────────────────────────────────
  async assign(userId: string, dto: AssignRoleDto, assignedByUserId: string): Promise<object> {
    const [role] = await db.select().from(roles).where(and(eq(roles.id, dto.roleId), isNull(roles.deletedAt))).limit(1);
    if (!role) throw new AppError('Role not found', 404);
    if (role.status === 'archived') throw new AppError('Cannot assign an archived role', 400);

    // Guard against org-wide duplicate (NULL departmentId — Postgres treats NULLs as distinct)
    if (!dto.departmentId) {
      const [existing] = await db
        .select({ id: userRoles.id })
        .from(userRoles)
        .where(and(eq(userRoles.userId, userId), eq(userRoles.roleId, dto.roleId), isNull(userRoles.departmentId), isNull(userRoles.deletedAt)))
        .limit(1);
      if (existing) throw new AppError('User already has this org-wide role assignment', 409);
    }

    const [assignment] = await db
      .insert(userRoles)
      .values({
        userId,
        roleId: dto.roleId,
        departmentId: dto.departmentId,
        assignedByUserId,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : undefined,
      })
      .returning();

    logger.info('Role assigned to user', { userId, roleId: dto.roleId, assignmentId: assignment.id });
    return assignment;
  }

  // ── List roles for user ───────────────────────────────────────────────────
  async listForUser(userId: string, dto: ListUserRolesDto): Promise<object[]> {
    const now = new Date();
    const conditions = [eq(userRoles.userId, userId)];

    if (!dto.includeRevoked) conditions.push(isNull(userRoles.deletedAt));
    if (!dto.includeExpired) {
      conditions.push(or(isNull(userRoles.expiresAt), gt(userRoles.expiresAt, now))!);
    }

    return db.query.userRoles.findMany({
      where: and(...conditions),
      with: {
        role: {
          columns: { id: true, key: true, name: true, level: true, type: true, organizationId: true },
        },
        assignedBy: { columns: { id: true, fullName: true, email: true } },
      },
      orderBy: [userRoles.assignedAt],
    });
  }

  // ── Get active role IDs for user (used in permission gate) ───────────────
  async getActiveRoleIds(userId: string): Promise<string[]> {
    const now = new Date();
    const rows = await db
      .select({ roleId: userRoles.roleId })
      .from(userRoles)
      .where(
        and(
          eq(userRoles.userId, userId),
          isNull(userRoles.deletedAt),
          or(isNull(userRoles.expiresAt), gt(userRoles.expiresAt, now))!,
        ),
      );
    return rows.map((r) => r.roleId);
  }

  // ── Revoke (soft-delete) assignment ──────────────────────────────────────
  async revoke(assignmentId: string, userId: string): Promise<void> {
    const [assignment] = await db
      .select()
      .from(userRoles)
      .where(and(eq(userRoles.id, assignmentId), eq(userRoles.userId, userId), isNull(userRoles.deletedAt)))
      .limit(1);

    if (!assignment) throw new AppError('Role assignment not found', 404);

    await db.update(userRoles).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(userRoles.id, assignmentId));
    logger.info('Role assignment revoked', { assignmentId, userId });
  }

  // ── Revoke all roles for user (on account delete/deactivate) ─────────────
  async revokeAll(userId: string): Promise<void> {
    await db.update(userRoles).set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(userRoles.userId, userId), isNull(userRoles.deletedAt)));
    logger.info('All role assignments revoked', { userId });
  }
}

export const userRoleService = new UserRoleService();
