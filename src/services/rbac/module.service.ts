import { db } from '@db/index';
import { modules } from '@db/schema';

// Keys seeded at boot — key renaming or global-disabling breaks runtime permission checks
const SYSTEM_MODULE_KEYS = new Set([
  'rfq', 'orders', 'kyc', 'catalog', 'warehouse',
  'auction', 'rbac', 'onboarding', 'finance', 'reports',
]);
import { AppError } from '@apptypes/index';
import { eq, and, isNull, count, desc } from 'drizzle-orm';
import { logger } from '@utils/logger';
import type { CreateModuleDto, UpdateModuleDto } from '@validators/rbac.validators';

export class ModuleService {
  async create(dto: CreateModuleDto): Promise<object> {
    const [existing] = await db.select({ id: modules.id }).from(modules).where(eq(modules.key, dto.key)).limit(1);
    if (existing) throw new AppError(`Module key '${dto.key}' already exists`, 409);

    const [mod] = await db.insert(modules).values(dto).returning();
    logger.info('Module created', { key: dto.key });
    return mod;
  }

  async list(includeInactive = false): Promise<object[]> {
    const query = db.select().from(modules);
    if (!includeInactive) {
      return query.where(eq(modules.isActive, true)).orderBy(modules.sortOrder);
    }
    return query.orderBy(modules.sortOrder);
  }

  async getById(id: string): Promise<object> {
    const [mod] = await db.select().from(modules).where(eq(modules.id, id)).limit(1);
    if (!mod) throw new AppError('Module not found', 404);
    return mod;
  }

  async getByKey(key: string): Promise<object> {
    const [mod] = await db.select().from(modules).where(eq(modules.key, key)).limit(1);
    if (!mod) throw new AppError(`Module '${key}' not found`, 404);
    return mod;
  }

  async update(id: string, dto: UpdateModuleDto): Promise<object> {
    const [existing] = await db.select({ id: modules.id, key: modules.key }).from(modules).where(eq(modules.id, id)).limit(1);
    if (!existing) throw new AppError('Module not found', 404);

    if (SYSTEM_MODULE_KEYS.has(existing.key) && (dto as Record<string, unknown>).key !== undefined) {
      throw new AppError(`System module key '${existing.key}' cannot be changed`, 403);
    }

    const [updated] = await db.update(modules).set({ ...dto, updatedAt: new Date() }).where(eq(modules.id, id)).returning();
    return updated;
  }

  async toggleActive(id: string, isActive: boolean): Promise<object> {
    const [existing] = await db.select({ key: modules.key }).from(modules).where(eq(modules.id, id)).limit(1);
    if (!existing) throw new AppError('Module not found', 404);

    if (!isActive && SYSTEM_MODULE_KEYS.has(existing.key)) {
      throw new AppError(`System module '${existing.key}' cannot be disabled`, 403);
    }

    const [updated] = await db.update(modules).set({ isActive, updatedAt: new Date() }).where(eq(modules.id, id)).returning();
    if (!updated) throw new AppError('Module not found', 404);
    logger.info('Module toggled', { id, isActive });
    return updated;
  }
}

export const moduleService = new ModuleService();
