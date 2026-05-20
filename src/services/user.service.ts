import { db } from '@db/index';
import { users, sessions, organizations } from '@db/schema';
import { AppError } from '@apptypes/index';
import { eq, and, isNull, ilike, or, count, desc } from 'drizzle-orm';
import { logger } from '@utils/logger';
import { hashPassword } from '@utils/hash';
import type { ListUsersDto, AdminUpdateUserDto, CreateWarehouseUserDto, ApproveOnboardingDto, RejectOnboardingDto } from '@validators/user.validators';

export class UserService {
  async list(dto: ListUsersDto) {
    const conditions = [isNull(users.deletedAt)];
    if (dto.status) conditions.push(eq(users.status, dto.status));
    if (dto.orgId) conditions.push(eq(users.organizationId, dto.orgId));
    if (dto.hasBuyerAccess !== undefined) conditions.push(eq(users.hasBuyerAccess, dto.hasBuyerAccess));
    if (dto.hasSellerAccess !== undefined) conditions.push(eq(users.hasSellerAccess, dto.hasSellerAccess));
    if (dto.hasSupplierAccess !== undefined) conditions.push(eq(users.hasSupplierAccess, dto.hasSupplierAccess));
    if (dto.hasFactoryAccess !== undefined) conditions.push(eq(users.hasFactoryAccess, dto.hasFactoryAccess));
    if (dto.hasWarehouseAccess !== undefined) conditions.push(eq(users.hasWarehouseAccess, dto.hasWarehouseAccess));
    if (dto.hasOnboardingAccess !== undefined) conditions.push(eq(users.hasOnboardingAccess, dto.hasOnboardingAccess));
    if (dto.search) {
      conditions.push(
        or(
          ilike(users.email, `%${dto.search}%`),
          ilike(users.fullName, `%${dto.search}%`),
        )!,
      );
    }

    const offset = (dto.page - 1) * dto.limit;

    const [rows, [{ total }]] = await Promise.all([
      db
        .select({
          id: users.id,
          email: users.email,
          fullName: users.fullName,
          phone: users.phone,
          organizationId: users.organizationId,
          status: users.status,
          isActive: users.isActive,
          isEmailVerified: users.isEmailVerified,
          hasBuyerAccess: users.hasBuyerAccess,
          hasSellerAccess: users.hasSellerAccess,
          hasSupplierAccess: users.hasSupplierAccess,
          hasFactoryAccess: users.hasFactoryAccess,
          hasWarehouseAccess: users.hasWarehouseAccess,
          hasOnboardingAccess: users.hasOnboardingAccess,
          isPlatformAdmin: users.isPlatformAdmin,
          lastLoginAt: users.lastLoginAt,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(and(...conditions))
        .orderBy(desc(users.createdAt))
        .limit(dto.limit)
        .offset(offset),
      db.select({ total: count() }).from(users).where(and(...conditions)),
    ]);

    return { data: rows, total: Number(total), page: dto.page, limit: dto.limit };
  }

  async getById(userId: string): Promise<object> {
    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        organizationId: users.organizationId,
        status: users.status,
        isActive: users.isActive,
        isEmailVerified: users.isEmailVerified,
        isPhoneVerified: users.isPhoneVerified,
        hasBuyerAccess: users.hasBuyerAccess,
        hasSellerAccess: users.hasSellerAccess,
        hasSupplierAccess: users.hasSupplierAccess,
        hasFactoryAccess: users.hasFactoryAccess,
        hasWarehouseAccess: users.hasWarehouseAccess,
        hasOnboardingAccess: users.hasOnboardingAccess,
        isPlatformAdmin: users.isPlatformAdmin,
        twoFaEnabled: users.twoFaEnabled,
        lastLoginAt: users.lastLoginAt,
        accountCreationMethod: users.accountCreationMethod,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);

    if (!user) throw new AppError('User not found', 404);
    return user;
  }

  async adminUpdate(userId: string, dto: AdminUpdateUserDto, requesterId: string): Promise<object> {
    if (userId === requesterId && dto.isActive === false) {
      throw new AppError('Cannot deactivate your own account', 403);
    }

    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);

    if (!existing) throw new AppError('User not found', 404);

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (dto.fullName !== undefined) updates.fullName = dto.fullName;
    if (dto.isActive !== undefined) updates.isActive = dto.isActive;
    if (dto.hasBuyerAccess !== undefined) updates.hasBuyerAccess = dto.hasBuyerAccess;
    if (dto.hasSellerAccess !== undefined) updates.hasSellerAccess = dto.hasSellerAccess;
    if (dto.hasSupplierAccess !== undefined) updates.hasSupplierAccess = dto.hasSupplierAccess;
    if (dto.hasFactoryAccess !== undefined) updates.hasFactoryAccess = dto.hasFactoryAccess;
    if (dto.hasWarehouseAccess !== undefined) updates.hasWarehouseAccess = dto.hasWarehouseAccess;
    if (dto.hasOnboardingAccess !== undefined) updates.hasOnboardingAccess = dto.hasOnboardingAccess;
    if (dto.status !== undefined) updates.status = dto.status;

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, userId))
      .returning();

    // If deactivated → revoke all sessions
    if (dto.isActive === false) {
      await db
        .update(sessions)
        .set({ revoked: true })
        .where(eq(sessions.userId, userId));
      logger.info('User deactivated, all sessions revoked', { userId });
    }

    return this.sanitize(updated);
  }

  async deactivate(userId: string, requesterId: string): Promise<void> {
    if (userId === requesterId) throw new AppError('Cannot deactivate your own account', 403);

    const [target] = await db
      .select({ isPlatformAdmin: users.isPlatformAdmin })
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);
    if (!target) throw new AppError('User not found', 404);

    if (target.isPlatformAdmin) {
      const [{ total }] = await db
        .select({ total: count() })
        .from(users)
        .where(and(eq(users.isPlatformAdmin, true), eq(users.isActive, true), isNull(users.deletedAt)));
      if (Number(total) <= 1) throw new AppError('Cannot deactivate the last platform admin', 403);
    }

    await db
      .update(users)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(users.id, userId));

    await db
      .update(sessions)
      .set({ revoked: true })
      .where(eq(sessions.userId, userId));

    logger.info('User deactivated', { userId });
  }

  async activate(userId: string): Promise<void> {
    await db
      .update(users)
      .set({ isActive: true, status: 'active', updatedAt: new Date() })
      .where(eq(users.id, userId));
    logger.info('User activated', { userId });
  }

  async softDelete(userId: string, requesterId: string): Promise<void> {
    if (userId === requesterId) throw new AppError('Cannot delete your own account', 403);

    const [target] = await db
      .select({ isPlatformAdmin: users.isPlatformAdmin })
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);
    if (!target) throw new AppError('User not found', 404);

    if (target.isPlatformAdmin) {
      const [{ total }] = await db
        .select({ total: count() })
        .from(users)
        .where(and(eq(users.isPlatformAdmin, true), eq(users.isActive, true), isNull(users.deletedAt)));
      if (Number(total) <= 1) throw new AppError('Cannot delete the last platform admin', 403);
    }

    // Never hard-delete (financial/legal audit)
    await db
      .update(users)
      .set({ deletedAt: new Date(), isActive: false, updatedAt: new Date() })
      .where(eq(users.id, userId));

    await db
      .update(sessions)
      .set({ revoked: true })
      .where(eq(sessions.userId, userId));

    logger.info('User soft-deleted', { userId });
  }

  async createWarehouseUser(dto: CreateWarehouseUserDto, createdByUserId: string): Promise<object> {
    const [existingEmail] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, dto.email), isNull(users.deletedAt)))
      .limit(1);

    if (existingEmail) throw new AppError('Email already registered', 409);

    const [org] = await db
      .select({ id: organizations.id, orgType: organizations.orgType })
      .from(organizations)
      .where(and(eq(organizations.id, dto.organizationId), isNull(organizations.deletedAt)))
      .limit(1);

    if (!org) throw new AppError('Organization not found', 404);
    if (org.orgType !== 'warehouse') throw new AppError('Organization must be of type warehouse', 422);

    const passwordHash = await hashPassword(dto.password);

    const [user] = await db
      .insert(users)
      .values({
        email: dto.email,
        passwordHash,
        fullName: dto.fullName,
        phone: dto.phone,
        organizationId: dto.organizationId,
        hasWarehouseAccess: true,
        isActive: true,
        isEmailVerified: true,
        status: 'active',
        accountCreationMethod: 'admin_created',
        createdByUserId,
      })
      .returning();

    logger.info('Warehouse user created by admin', { userId: user.id, createdByUserId });
    return this.sanitize(user);
  }

  async listPendingOnboarding(): Promise<object> {
    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        organizationId: users.organizationId,
        status: users.status,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(and(eq(users.status, 'pending_approval'), isNull(users.deletedAt)))
      .orderBy(desc(users.createdAt));

    return { data: rows, total: rows.length };
  }

  async approveOnboarding(userId: string, dto: ApproveOnboardingDto): Promise<object> {
    const [user] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, userId), eq(users.status, 'pending_approval'), isNull(users.deletedAt)))
      .limit(1);

    if (!user) throw new AppError('Pending onboarding user not found', 404);

    const updates: Record<string, unknown> = {
      hasOnboardingAccess: false,
      isActive: true,
      status: 'active',
      updatedAt: new Date(),
    };

    if (dto.type === 'supplier' || dto.type === 'both') updates.hasSupplierAccess = true;
    if (dto.type === 'factory' || dto.type === 'both') updates.hasFactoryAccess = true;

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, userId))
      .returning();

    // Update org type if user has an org
    if (user.organizationId && dto.type !== 'both') {
      const newOrgType = dto.type === 'supplier' ? 'supplier' : 'factory';
      await db
        .update(organizations)
        .set({ orgType: newOrgType, updatedAt: new Date() })
        .where(eq(organizations.id, user.organizationId));
    }

    logger.info('Onboarding approved', { userId, type: dto.type });
    return this.sanitize(updated);
  }

  async rejectOnboarding(userId: string, dto: RejectOnboardingDto): Promise<void> {
    const [user] = await db
      .select({ id: users.id, status: users.status })
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);

    if (!user) throw new AppError('User not found', 404);
    if (user.status !== 'pending_approval') throw new AppError('User is not pending approval', 400);

    await db
      .update(users)
      .set({ status: 'rejected', hasOnboardingAccess: false, updatedAt: new Date() })
      .where(eq(users.id, userId));

    logger.info('Onboarding rejected', { userId, reason: dto.reason });
  }

  private sanitize(user: typeof users.$inferSelect): object {
    const { passwordHash, passwordResetTokenHash, passwordResetExpires,
      emailVerificationToken, emailVerificationExpires, inviteToken,
      inviteTokenExpiresAt, twoFaSecret, ...safe } = user;
    return safe;
  }
}

export const userService = new UserService();
