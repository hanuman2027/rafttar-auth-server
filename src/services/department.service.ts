import { randomUUID } from 'crypto';
import { db } from '@db/index';
import { departments } from '@db/schema';
import { eq, and, isNull, like, sql } from 'drizzle-orm';
import { AppError } from '@apptypes/index';
import { logger } from '@utils/logger';

export interface CreateDepartmentDto {
  name: string;
  parentDepartmentId?: string;
  headUserId?: string;
}

export interface UpdateDepartmentDto {
  name?: string;
  headUserId?: string | null;
  status?: 'active' | 'archived';
}

export interface ReparentDepartmentDto {
  newParentId: string | null; // null = make this dept a root
}

export interface ListDepartmentsOptions {
  includeArchived?: boolean;
  parentId?: string | null; // null = root depts only, undefined = all
}

export interface DepartmentTreeNode {
  id: string;
  name: string;
  path: string;
  level: number;
  status: string;
  headUserId: string | null;
  parentDepartmentId: string | null;
  children?: DepartmentTreeNode[];
}

export class DepartmentService {
  // ── Create ──────────────────────────────────────────────────────────────────
  async create(orgId: string, dto: CreateDepartmentDto, actorId: string) {
    // Generate UUID client-side so we can build the materialized path before insert
    const newId = randomUUID();
    let path: string;
    let level: number;

    if (dto.parentDepartmentId) {
      const [parent] = await db
        .select({ id: departments.id, path: departments.path, level: departments.level, organizationId: departments.organization_id, deletedAt: departments.deleted_at })
        .from(departments)
        .where(eq(departments.id, dto.parentDepartmentId))
        .limit(1);

      if (!parent) {
        throw new AppError('Parent department not found', 404);
      }
      if (parent.organizationId !== orgId) {
        throw new AppError('Parent department belongs to a different organization', 403);
      }
      if (parent.deletedAt) {
        throw new AppError('Cannot create child under a deleted department', 400);
      }

      path = `${parent.path}/${newId}`;
      level = parent.level + 1;
    } else {
      // Root department
      path = `/${newId}`;
      level = 0;
    }

    const [created] = await db
      .insert(departments)
      .values({
        id: newId,
        organization_id: orgId,
        parent_department_id: dto.parentDepartmentId ?? null,
        name: dto.name,
        head_user_id: dto.headUserId ?? null,
        path,
        level,
        status: 'active',
      })
      .returning();

    logger.info('Department created', { id: newId, orgId, name: dto.name, level, actorId });
    return created;
  }

  // ── List ────────────────────────────────────────────────────────────────────
  async list(orgId: string, options: ListDepartmentsOptions = {}) {
    const conditions = [
      eq(departments.organization_id, orgId),
      isNull(departments.deleted_at),
    ];

    if (!options.includeArchived) {
      conditions.push(eq(departments.status, 'active'));
    }

    if (options.parentId === null) {
      // Root depts only
      conditions.push(isNull(departments.parent_department_id));
    } else if (options.parentId) {
      conditions.push(eq(departments.parent_department_id, options.parentId));
    }

    return db
      .select()
      .from(departments)
      .where(and(...conditions))
      .orderBy(departments.level, departments.name);
  }

  // ── Get by ID ───────────────────────────────────────────────────────────────
  async getById(deptId: string, orgId: string) {
    const [dept] = await db
      .select()
      .from(departments)
      .where(
        and(
          eq(departments.id, deptId),
          eq(departments.organization_id, orgId),
          isNull(departments.deleted_at),
        ),
      )
      .limit(1);

    if (!dept) throw new AppError('Department not found', 404);
    return dept;
  }

  // ── Get subtree (dept + all descendants) ────────────────────────────────────
  async getSubtree(deptId: string, orgId: string) {
    const [root] = await db
      .select({ path: departments.path })
      .from(departments)
      .where(
        and(
          eq(departments.id, deptId),
          eq(departments.organization_id, orgId),
          isNull(departments.deleted_at),
        ),
      )
      .limit(1);

    if (!root) throw new AppError('Department not found', 404);

    // Match the root itself AND all descendants: path = '/root' OR path LIKE '/root/%'
    return db
      .select()
      .from(departments)
      .where(
        and(
          eq(departments.organization_id, orgId),
          isNull(departments.deleted_at),
          // path equals root path OR starts with root path + '/'
          sql`(${departments.path} = ${root.path} OR ${departments.path} LIKE ${root.path + '/%'})`,
        ),
      )
      .orderBy(departments.level, departments.name);
  }

  // ── Update ──────────────────────────────────────────────────────────────────
  async update(deptId: string, orgId: string, dto: UpdateDepartmentDto) {
    await this.getById(deptId, orgId); // existence check

    const updatePayload: Partial<typeof departments.$inferInsert> = {
      updated_at: new Date(),
    };
    if (dto.name !== undefined) updatePayload.name = dto.name;
    if (dto.headUserId !== undefined) updatePayload.head_user_id = dto.headUserId;
    if (dto.status !== undefined) updatePayload.status = dto.status;

    const [updated] = await db
      .update(departments)
      .set(updatePayload)
      .where(eq(departments.id, deptId))
      .returning();

    return updated;
  }

  // ── Reparent ─────────────────────────────────────────────────────────────────
  // Moves a department to a new parent (or makes it a root).
  // Updates path and level for the dept AND all its descendants atomically.
  async reparent(deptId: string, orgId: string, dto: ReparentDepartmentDto, actorId: string) {
    const [current] = await db
      .select()
      .from(departments)
      .where(
        and(
          eq(departments.id, deptId),
          eq(departments.organization_id, orgId),
          isNull(departments.deleted_at),
        ),
      )
      .limit(1);

    if (!current) throw new AppError('Department not found', 404);

    // Cycle detection: newParentId cannot be a descendant of current dept
    if (dto.newParentId) {
      const [newParent] = await db
        .select({ path: departments.path, level: departments.level, organizationId: departments.organization_id, deletedAt: departments.deleted_at })
        .from(departments)
        .where(eq(departments.id, dto.newParentId))
        .limit(1);

      if (!newParent) throw new AppError('New parent department not found', 404);
      if (newParent.organizationId !== orgId) throw new AppError('New parent belongs to a different organization', 403);
      if (newParent.deletedAt) throw new AppError('Cannot reparent to a deleted department', 400);

      // Check for cycle: if the new parent's path starts with current dept's path,
      // moving current under new parent would create a cycle.
      if (
        newParent.path === current.path ||
        newParent.path.startsWith(current.path + '/')
      ) {
        throw new AppError('Cannot move a department under one of its own descendants (cycle)', 400);
      }

      const newPath = `${newParent.path}/${deptId}`;
      const newLevel = newParent.level + 1;
      const levelDelta = newLevel - current.level;

      await db.transaction(async (tx) => {
        // Update all descendants first (before updating current, which would change the prefix)
        // Descendants: path LIKE 'currentPath/%'
        await tx.execute(sql`
          UPDATE departments
          SET
            path = CONCAT(${newPath}, SUBSTRING(path, ${current.path.length + 1})),
            level = level + ${levelDelta},
            updated_at = NOW()
          WHERE organization_id = ${orgId}
            AND path LIKE ${current.path + '/%'}
            AND deleted_at IS NULL
        `);

        // Update the dept itself
        await tx
          .update(departments)
          .set({
            parent_department_id: dto.newParentId,
            path: newPath,
            level: newLevel,
            updated_at: new Date(),
          })
          .where(eq(departments.id, deptId));
      });

      logger.info('Department reparented', { deptId, from: current.parent_department_id, to: dto.newParentId, actorId });
    } else {
      // Making it a root department
      const newPath = `/${deptId}`;
      const newLevel = 0;
      const levelDelta = newLevel - current.level;

      await db.transaction(async (tx) => {
        await tx.execute(sql`
          UPDATE departments
          SET
            path = CONCAT(${newPath}, SUBSTRING(path, ${current.path.length + 1})),
            level = level + ${levelDelta},
            updated_at = NOW()
          WHERE organization_id = ${orgId}
            AND path LIKE ${current.path + '/%'}
            AND deleted_at IS NULL
        `);

        await tx
          .update(departments)
          .set({
            parent_department_id: null,
            path: newPath,
            level: 0,
            updated_at: new Date(),
          })
          .where(eq(departments.id, deptId));
      });

      logger.info('Department moved to root', { deptId, actorId });
    }

    return this.getById(deptId, orgId);
  }

  // ── Soft delete ──────────────────────────────────────────────────────────────
  async softDelete(deptId: string, orgId: string, actorId: string) {
    const dept = await this.getById(deptId, orgId);

    // Check for active children
    const [child] = await db
      .select({ id: departments.id })
      .from(departments)
      .where(
        and(
          eq(departments.parent_department_id, deptId),
          isNull(departments.deleted_at),
        ),
      )
      .limit(1);

    if (child) {
      throw new AppError(
        'Cannot delete a department that has active sub-departments. Archive or move them first.',
        409,
      );
    }

    await db
      .update(departments)
      .set({ deleted_at: new Date(), updated_at: new Date() })
      .where(eq(departments.id, deptId));

    logger.info('Department soft-deleted', { deptId, orgId, actorId });
    return { id: deptId, deletedAt: new Date() };
  }

  // ── Build tree (flat list → nested tree) ─────────────────────────────────────
  buildTree(flatList: typeof departments.$inferSelect[]): DepartmentTreeNode[] {
    const map = new Map<string, DepartmentTreeNode>();
    const roots: DepartmentTreeNode[] = [];

    for (const dept of flatList) {
      map.set(dept.id, {
        id: dept.id,
        name: dept.name,
        path: dept.path,
        level: dept.level,
        status: dept.status,
        headUserId: dept.head_user_id,
        parentDepartmentId: dept.parent_department_id,
        children: [],
      });
    }

    for (const dept of flatList) {
      const node = map.get(dept.id)!;
      if (dept.parent_department_id && map.has(dept.parent_department_id)) {
        map.get(dept.parent_department_id)!.children!.push(node);
      } else {
        roots.push(node);
      }
    }

    return roots;
  }
}

export const departmentService = new DepartmentService();
