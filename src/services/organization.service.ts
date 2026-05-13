import { db } from '@db/index';
import { organizations, users } from '@db/schema';
import { AppError } from '@apptypes/index';
import { eq, and, isNull, ilike, count, desc } from 'drizzle-orm';
import { logger } from '@utils/logger';
import type { CreateOrganizationDto, UpdateOrganizationDto, UpdateOrgStatusDto, ListOrganizationsDto } from '@validators/organization.validators';

export class OrganizationService {
  async create(dto: CreateOrganizationDto, createdByUserId: string): Promise<object> {
    const [org] = await db
      .insert(organizations)
      .values({
        name: dto.name,
        orgType: dto.orgType,
        notes: dto.notes,
        createdByUserId,
        source: 'admin_created',
      })
      .returning();

    logger.info('Organization created', { orgId: org.id, createdBy: createdByUserId });
    return org;
  }

  async getById(orgId: string): Promise<object> {
    const [org] = await db
      .select()
      .from(organizations)
      .where(and(eq(organizations.id, orgId), isNull(organizations.deletedAt)))
      .limit(1);

    if (!org) throw new AppError('Organization not found', 404);
    return org;
  }

  async update(orgId: string, dto: UpdateOrganizationDto): Promise<object> {
    const [existing] = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(and(eq(organizations.id, orgId), isNull(organizations.deletedAt)))
      .limit(1);

    if (!existing) throw new AppError('Organization not found', 404);

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (dto.name !== undefined) updates.name = dto.name;
    if (dto.notes !== undefined) updates.notes = dto.notes;

    const [updated] = await db
      .update(organizations)
      .set(updates)
      .where(eq(organizations.id, orgId))
      .returning();

    return updated;
  }

  async updateStatus(orgId: string, dto: UpdateOrgStatusDto): Promise<object> {
    const [existing] = await db
      .select()
      .from(organizations)
      .where(and(eq(organizations.id, orgId), isNull(organizations.deletedAt)))
      .limit(1);

    if (!existing) throw new AppError('Organization not found', 404);

    const [updated] = await db
      .update(organizations)
      .set({ status: dto.status, updatedAt: new Date() })
      .where(eq(organizations.id, orgId))
      .returning();

    // If suspending/closing → revoke all sessions of all members
    if (dto.status === 'suspended' || dto.status === 'closed') {
      const members = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.organizationId, orgId));

      const { sessions } = await import('@db/schema');
      for (const member of members) {
        await db
          .update(sessions)
          .set({ revoked: true })
          .where(eq(sessions.userId, member.id));
      }
      logger.info('All org member sessions revoked', { orgId, reason: dto.status });
    }

    logger.info('Organization status updated', { orgId, status: dto.status });
    return updated;
  }

  async getMembers(orgId: string) {
    return db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        status: users.status,
        isActive: users.isActive,
        hasBuyerAccess: users.hasBuyerAccess,
        hasSellerAccess: users.hasSellerAccess,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(and(eq(users.organizationId, orgId), isNull(users.deletedAt)));
  }

  async list(dto: ListOrganizationsDto) {
    const conditions = [isNull(organizations.deletedAt)];
    if (dto.orgType) conditions.push(eq(organizations.orgType, dto.orgType));
    if (dto.status) conditions.push(eq(organizations.status, dto.status));
    if (dto.search) conditions.push(ilike(organizations.name, `%${dto.search}%`));

    const offset = (dto.page - 1) * dto.limit;

    const [rows, [{ total }]] = await Promise.all([
      db
        .select()
        .from(organizations)
        .where(and(...conditions))
        .orderBy(desc(organizations.createdAt))
        .limit(dto.limit)
        .offset(offset),
      db.select({ total: count() }).from(organizations).where(and(...conditions)),
    ]);

    return { data: rows, total: Number(total), page: dto.page, limit: dto.limit };
  }

  async softDelete(orgId: string): Promise<void> {
    await db
      .update(organizations)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(organizations.id, orgId));
    logger.info('Organization soft-deleted', { orgId });
  }
}

export const organizationService = new OrganizationService();
