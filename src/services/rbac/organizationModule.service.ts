import { db } from '@db/index';
import { organizationModules, modules, organizations } from '@db/schema';
import { AppError } from '@apptypes/index';
import { eq, and, isNull, count } from 'drizzle-orm';
import { logger } from '@utils/logger';
import type { EnableModuleDto, ListOrgModulesDto } from '@validators/rbac.validators';

export class OrganizationModuleService {
  // ── Enable module for org ─────────────────────────────────────────────────
  async enable(orgId: string, dto: EnableModuleDto, enabledByUserId: string): Promise<object> {
    const [org] = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, orgId)).limit(1);
    if (!org) throw new AppError('Organization not found', 404);

    const [module] = await db.select().from(modules).where(and(eq(modules.id, dto.moduleId), eq(modules.isActive, true))).limit(1);
    if (!module) throw new AppError('Module not found or globally inactive', 404);

    // Check if already enabled (might be soft-disabled)
    const [existing] = await db
      .select()
      .from(organizationModules)
      .where(and(eq(organizationModules.organizationId, orgId), eq(organizationModules.moduleId, dto.moduleId)))
      .limit(1);

    if (existing) {
      if (!existing.disabledAt) throw new AppError('Module already enabled for this organization', 409);
      // Re-enable: clear disabledAt
      const [updated] = await db
        .update(organizationModules)
        .set({ disabledAt: null, enabledByUserId, enabledAt: new Date(), updatedAt: new Date() })
        .where(eq(organizationModules.id, existing.id))
        .returning();
      logger.info('Module re-enabled for org', { orgId, moduleId: dto.moduleId });
      return updated;
    }

    const [row] = await db
      .insert(organizationModules)
      .values({ organizationId: orgId, moduleId: dto.moduleId, enabledByUserId })
      .returning();

    logger.info('Module enabled for org', { orgId, moduleId: dto.moduleId });
    return row;
  }

  // ── Disable module for org (soft-disable — preserves audit) ──────────────
  async disable(orgId: string, moduleId: string): Promise<void> {
    const [existing] = await db
      .select()
      .from(organizationModules)
      .where(and(eq(organizationModules.organizationId, orgId), eq(organizationModules.moduleId, moduleId)))
      .limit(1);

    if (!existing) throw new AppError('Module not enabled for this org', 404);
    if (existing.disabledAt) throw new AppError('Module already disabled', 400);

    await db
      .update(organizationModules)
      .set({ disabledAt: new Date(), updatedAt: new Date() })
      .where(eq(organizationModules.id, existing.id));

    logger.info('Module disabled for org', { orgId, moduleId });
  }

  // ── List modules for org ──────────────────────────────────────────────────
  async listForOrg(orgId: string, dto: ListOrgModulesDto): Promise<object[]> {
    const conditions = [eq(organizationModules.organizationId, orgId)];
    if (!dto.includeDisabled) conditions.push(isNull(organizationModules.disabledAt));

    return db.query.organizationModules.findMany({
      where: and(...conditions),
      with: {
        module: { columns: { key: true, name: true, group: true, description: true, isActive: true } },
        enabledBy: { columns: { id: true, fullName: true } },
      },
      orderBy: [organizationModules.enabledAt],
    });
  }

  // ── Check if a specific module is enabled for an org (Gate 3) ────────────
  async isEnabled(orgId: string, moduleKey: string): Promise<boolean> {
    const [row] = await db
      .select({ id: organizationModules.id })
      .from(organizationModules)
      .innerJoin(modules, eq(organizationModules.moduleId, modules.id))
      .where(
        and(
          eq(organizationModules.organizationId, orgId),
          eq(modules.key, moduleKey),
          eq(modules.isActive, true),
          isNull(organizationModules.disabledAt),
        ),
      )
      .limit(1);
    return !!row;
  }
}

export const organizationModuleService = new OrganizationModuleService();
