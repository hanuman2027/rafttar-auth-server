import { db } from '@db/index';
import { permissions, roles, modules, actions } from '@db/schema';
import { AppError } from '@apptypes/index';
import { eq, and } from 'drizzle-orm';
import { logger } from '@utils/logger';
import type { UpsertPermissionDto, BulkUpsertPermissionsDto } from '@validators/rbac.validators';

export class PermissionService {
  // ── Upsert single permission ──────────────────────────────────────────────
  async upsert(roleId: string, dto: UpsertPermissionDto, grantedByUserId: string): Promise<object> {
    const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.id, roleId)).limit(1);
    if (!role) throw new AppError('Role not found', 404);

    const [existing] = await db
      .select()
      .from(permissions)
      .where(and(eq(permissions.roleId, roleId), eq(permissions.moduleId, dto.moduleId), eq(permissions.actionId, dto.actionId)))
      .limit(1);

    if (existing) {
      const [updated] = await db
        .update(permissions)
        .set({ granted: dto.granted, accessLevel: dto.accessLevel, grantedByUserId, grantedAt: new Date(), updatedAt: new Date() })
        .where(eq(permissions.id, existing.id))
        .returning();
      return updated;
    }

    const [created] = await db
      .insert(permissions)
      .values({ roleId, ...dto, grantedByUserId })
      .returning();

    logger.info('Permission upserted', { roleId, moduleId: dto.moduleId, actionId: dto.actionId, granted: dto.granted });
    return created;
  }

  // ── Bulk upsert (permission matrix UI) ───────────────────────────────────
  async bulkUpsert(roleId: string, dto: BulkUpsertPermissionsDto, grantedByUserId: string): Promise<object[]> {
    const results: object[] = [];
    for (const perm of dto.permissions) {
      const result = await this.upsert(roleId, perm, grantedByUserId);
      results.push(result);
    }
    logger.info('Bulk permissions upserted', { roleId, count: dto.permissions.length });
    return results;
  }

  // ── Get all permissions for a role (with module+action names) ────────────
  async getForRole(roleId: string): Promise<object[]> {
    return db.query.permissions.findMany({
      where: eq(permissions.roleId, roleId),
      with: {
        module: { columns: { key: true, name: true, group: true } },
        action: { columns: { key: true, name: true } },
      },
      orderBy: [permissions.moduleId, permissions.actionId],
    });
  }

  // ── Delete a specific permission grant ────────────────────────────────────
  async remove(roleId: string, moduleId: string, actionId: string): Promise<void> {
    const [existing] = await db
      .select({ id: permissions.id })
      .from(permissions)
      .where(and(eq(permissions.roleId, roleId), eq(permissions.moduleId, moduleId), eq(permissions.actionId, actionId)))
      .limit(1);

    if (!existing) throw new AppError('Permission not found', 404);

    await db.delete(permissions).where(eq(permissions.id, existing.id));
    logger.info('Permission removed', { roleId, moduleId, actionId });
  }

  // ── Get full permission matrix for a role (grouped by module) ────────────
  async getMatrix(roleId: string): Promise<Record<string, object[]>> {
    const perms = await this.getForRole(roleId) as Array<{
      module: { key: string; name: string; group: string };
      action: { key: string; name: string };
      granted: boolean;
      accessLevel: string;
    }>;

    const matrix: Record<string, object[]> = {};
    for (const p of perms) {
      const moduleKey = p.module.key;
      if (!matrix[moduleKey]) matrix[moduleKey] = [];
      matrix[moduleKey].push({
        action: p.action.key,
        actionName: p.action.name,
        granted: p.granted,
        accessLevel: p.accessLevel,
      });
    }
    return matrix;
  }
}

export const permissionService = new PermissionService();
