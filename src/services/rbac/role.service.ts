import { db } from '@db/index';
import { roles, permissions, userRoles } from '@db/schema';
import { AppError } from '@apptypes/index';
import { eq, and, isNull, or, count, desc } from 'drizzle-orm';
import { logger } from '@utils/logger';
import type { CreateRoleDto, UpdateRoleDto, ListRolesDto } from '@validators/rbac.validators';

export class RoleService {
  async create(dto: CreateRoleDto, createdByUserId: string): Promise<object> {
    // Guard against duplicate global role keys (org=null case)
    if (!dto.organizationId) {
      const [existing] = await db
        .select({ id: roles.id })
        .from(roles)
        .where(and(eq(roles.key, dto.key), isNull(roles.organizationId)))
        .limit(1);
      if (existing) throw new AppError(`Global role key '${dto.key}' already exists`, 409);
    }

    // Prevent cycle: parentRoleId must not be a descendant of this role
    // (simple depth check — unbounded chain detection is app responsibility)
    if (dto.parentRoleId) {
      await this.assertNotCyclicParent(null, dto.parentRoleId);
    }

    const [role] = await db
      .insert(roles)
      .values({ ...dto, createdByUserId })
      .returning();

    logger.info('Role created', { roleId: role.id, key: dto.key });
    return role;
  }

  async list(dto: ListRolesDto): Promise<object> {
    const conditions = [isNull(roles.deletedAt)];
    if (dto.organizationId) conditions.push(or(eq(roles.organizationId, dto.organizationId), isNull(roles.organizationId))!);
    if (dto.type) conditions.push(eq(roles.type, dto.type));
    if (dto.status) conditions.push(eq(roles.status, dto.status));

    const offset = (dto.page - 1) * dto.limit;
    const [rows, [{ total }]] = await Promise.all([
      db.select().from(roles).where(and(...conditions)).orderBy(roles.level, roles.name).limit(dto.limit).offset(offset),
      db.select({ total: count() }).from(roles).where(and(...conditions)),
    ]);
    return { data: rows, total: Number(total), page: dto.page, limit: dto.limit };
  }

  async getById(id: string): Promise<object> {
    const [role] = await db.select().from(roles).where(and(eq(roles.id, id), isNull(roles.deletedAt))).limit(1);
    if (!role) throw new AppError('Role not found', 404);
    return role;
  }

  async update(id: string, dto: UpdateRoleDto): Promise<object> {
    const [existing] = await db.select().from(roles).where(and(eq(roles.id, id), isNull(roles.deletedAt))).limit(1);
    if (!existing) throw new AppError('Role not found', 404);
    if (existing.type === 'system') throw new AppError('System roles cannot be modified', 403);

    if (dto.parentRoleId) await this.assertNotCyclicParent(id, dto.parentRoleId);

    const [updated] = await db.update(roles).set({ ...dto, updatedAt: new Date() }).where(eq(roles.id, id)).returning();
    return updated;
  }

  async softDelete(id: string): Promise<void> {
    const [existing] = await db.select().from(roles).where(and(eq(roles.id, id), isNull(roles.deletedAt))).limit(1);
    if (!existing) throw new AppError('Role not found', 404);
    if (existing.type === 'system') throw new AppError('System roles cannot be deleted', 403);

    await db.update(roles).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(roles.id, id));
    logger.info('Role soft-deleted', { roleId: id });
  }

  async getPermissions(roleId: string): Promise<object[]> {
    const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.id, roleId)).limit(1);
    if (!role) throw new AppError('Role not found', 404);

    return db.query.permissions.findMany({
      where: eq(permissions.roleId, roleId),
      with: {
        module: { columns: { key: true, name: true, group: true } },
        action: { columns: { key: true, name: true } },
      },
    });
  }

  // ── Cycle detection for role inheritance ──────────────────────────────────
  private async assertNotCyclicParent(roleId: string | null, parentRoleId: string): Promise<void> {
    let currentId: string | null | undefined = parentRoleId;
    const visited = new Set<string>();

    while (currentId) {
      if (roleId && currentId === roleId) {
        throw new AppError('Cyclic role inheritance detected', 400);
      }
      if (visited.has(currentId)) break;
      visited.add(currentId);

      const [parent] = await db.select({ parentRoleId: roles.parentRoleId }).from(roles).where(eq(roles.id, currentId)).limit(1);
      currentId = parent?.parentRoleId;
    }
  }
}

export const roleService = new RoleService();
