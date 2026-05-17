import { db } from '@db/index';
import { users, sessions, organizations } from '@db/schema';
import { AppError } from '@apptypes/index';
import { eq, and, isNull, ilike, or, count, desc } from 'drizzle-orm';
import { logger } from '@utils/logger';
import { hashPassword } from '@utils/hash';
import type { ListUsersDto, AdminUpdateUserDto, CreateWarehouseUserDto } from '@validators/user.validators';

export class UserService {
  async list(dto: ListUsersDto) {
    const conditions = [isNull(users.deletedAt)];
    if (dto.status) conditions.push(eq(users.status, dto.status));
    if (dto.orgId) conditions.push(eq(users.organizationId, dto.orgId));
    if (dto.hasBuyerAccess !== undefined) conditions.push(eq(users.hasBuyerAccess, dto.hasBuyerAccess));
    if (dto.hasSellerAccess !== undefined) conditions.push(eq(users.hasSellerAccess, dto.hasSellerAccess));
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

  async adminUpdate(userId: string, dto: AdminUpdateUserDto): Promise<object> {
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

  async deactivate(userId: string): Promise<void> {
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

  async softDelete(userId: string): Promise<void> {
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

  private sanitize(user: typeof users.$inferSelect): object {
    const { passwordHash, passwordResetTokenHash, passwordResetExpires,
      emailVerificationToken, emailVerificationExpires, inviteToken,
      inviteTokenExpiresAt, twoFaSecret, ...safe } = user;
    return safe;
  }
}

export const userService = new UserService();
