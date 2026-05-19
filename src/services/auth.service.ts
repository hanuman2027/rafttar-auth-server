import { db } from '@db/index';
import { users, organizations } from '@db/schema';
import { hashPassword, comparePassword, generateSecureToken, sha256 } from '@utils/hash';
import { emailService } from './email.service';
import { sessionService } from './session.service';
import { AppError, Platform, TokenPair } from '@apptypes/index';
import { eq, and, isNull, gt } from 'drizzle-orm';
import { config } from '@config/index';
import { logger } from '@utils/logger';
import type {
  RegisterDto,
  LoginDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  ChangePasswordDto,
  UpdateProfileDto,
} from '@validators/auth.validators';

export class AuthService {
  // ── Register ──────────────────────────────────────────────────────────────
  async register(dto: RegisterDto): Promise<{ userId: string; message: string }> {
    // Check existing email
    const [existing] = await db
      .select()
      .from(users)
      .where(and(eq(users.email, dto.email), isNull(users.deletedAt)))
      .limit(1);

    if (existing) throw new AppError('Email already registered', 409);

    const passwordHash = await hashPassword(dto.password);
    const emailVerificationToken = generateSecureToken(32);
    const emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h

    const { userId, userEmail, userFullName } = await db.transaction(async (tx) => {
      let orgId: string | null = null;
      if (dto.platform === 'onboarding' && dto.orgName) {
        const orgType = dto.orgType ?? 'supplier';
        const [org] = await tx
          .insert(organizations)
          .values({
            name: dto.orgName,
            orgType,
            source: 'self_registered',
          })
          .returning();
        orgId = org.id;
      } else if (dto.platform === 'buyer') {
        const [org] = await tx
          .insert(organizations)
          .values({
            name: dto.fullName + "'s Account",
            orgType: 'buyer',
            source: 'self_registered',
          })
          .returning();
        orgId = org.id;
      }

      const isOnboarding = dto.platform === 'onboarding';
      const [user] = await tx
        .insert(users)
        .values({
          email: dto.email,
          passwordHash,
          fullName: dto.fullName,
          phone: dto.phone,
          organizationId: orgId,
          hasBuyerAccess: dto.platform === 'buyer',
          hasOnboardingAccess: isOnboarding,
          isActive: !isOnboarding,
          status: isOnboarding ? 'pending_approval' : 'invited',
          accountCreationMethod: 'self_registered',
          emailVerificationToken,
          emailVerificationExpires,
        })
        .returning();

      // Set owner on org
      if (orgId) {
        await tx
          .update(organizations)
          .set({ ownerUserId: user.id })
          .where(eq(organizations.id, orgId));
      }

      return { userId: user.id, userEmail: user.email, userFullName: user.fullName };
    });

    // Send verification email outside transaction — failure must not roll back registration
    emailService
      .sendEmailVerification(userEmail, userFullName ?? 'User', emailVerificationToken, dto.platform)
      .catch((err) => logger.error('Failed to send verification email', { error: err.message }));

    logger.info('User registered', { userId, platform: dto.platform });

    return {
      userId,
      message: 'Registration successful. Please check your email to verify your account.',
    };
  }

  // ── Login ─────────────────────────────────────────────────────────────────
  async login(
    dto: LoginDto,
    meta: { ip?: string; userAgent?: string; deviceInfo?: Record<string, unknown> },
  ): Promise<TokenPair & { user: object }> {
    const [user] = await db
      .select()
      .from(users)
      .where(and(eq(users.email, dto.email), isNull(users.deletedAt)))
      .limit(1);

    // Constant-time comparison even on non-existent user
    const dummyHash = '$2a$12$invalidhashforcomparison';
    const passwordHash = user?.passwordHash ?? dummyHash;
    const passwordValid = await comparePassword(dto.password, passwordHash);

    if (!user || !passwordValid) {
      throw new AppError('Invalid email or password', 401);
    }

    if (!user.isActive) throw new AppError('Account is deactivated', 403);
    if (user.status === 'suspended') throw new AppError('Account is suspended', 403);
    if (!user.passwordHash) throw new AppError('Account setup incomplete. Please accept your invitation.', 403);

    // Platform-specific access check (platform admins bypass)
    if (!user.isPlatformAdmin) {
      if (dto.platform === 'buyer' && !user.hasBuyerAccess) {
        throw new AppError('No buyer platform access', 403);
      }
      if (dto.platform === 'supplier' && !user.hasSupplierAccess) {
        throw new AppError('No supplier platform access', 403);
      }
      if (dto.platform === 'factory' && !user.hasFactoryAccess) {
        throw new AppError('No factory platform access', 403);
      }
      if (dto.platform === 'warehouse' && !user.hasWarehouseAccess) {
        throw new AppError('No warehouse platform access', 403);
      }
      if (dto.platform === 'onboarding' && !user.hasOnboardingAccess) {
        throw new AppError('No onboarding access', 403);
      }
      if (dto.platform === 'admin') {
        throw new AppError('Admin access required', 403);
      }
    }

    // Check org status if user has an org (platform admins bypass)
    if (user.organizationId && !user.isPlatformAdmin) {
      const [org] = await db
        .select({ status: organizations.status, deletedAt: organizations.deletedAt })
        .from(organizations)
        .where(eq(organizations.id, user.organizationId))
        .limit(1);

      if (!org || org.deletedAt) throw new AppError('Your organization no longer exists', 403);
      if (org.status === 'suspended') throw new AppError('Your organization is suspended', 403);
      if (org.status === 'closed') throw new AppError('Your organization is closed', 403);
    }

    const tokens = await sessionService.createSession(user, dto.platform as Platform, meta);

    // Update last login
    await db
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, user.id));

    return {
      ...tokens,
      user: this.sanitizeUser(user),
    };
  }

  // ── Verify email ──────────────────────────────────────────────────────────
  async verifyEmail(token: string): Promise<void> {
    const [user] = await db
      .select()
      .from(users)
      .where(and(eq(users.emailVerificationToken, token), isNull(users.deletedAt)))
      .limit(1);

    if (!user) throw new AppError('Invalid verification token', 400);

    if (user.isEmailVerified) throw new AppError('Email already verified', 400);

    if (user.emailVerificationExpires && user.emailVerificationExpires < new Date()) {
      throw new AppError('Verification token expired. Please request a new one.', 400);
    }

    await db
      .update(users)
      .set({
        isEmailVerified: true,
        status: 'active',
        emailVerificationToken: null,
        emailVerificationExpires: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    logger.info('Email verified', { userId: user.id });
  }

  // ── Resend email verification ─────────────────────────────────────────────
  async resendEmailVerification(userId: string, platform: 'buyer' | 'onboarding'): Promise<void> {
    const [user] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);

    if (!user) throw new AppError('User not found', 404);
    if (user.isEmailVerified) throw new AppError('Email already verified', 400);

    const token = generateSecureToken(32);
    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await db
      .update(users)
      .set({ emailVerificationToken: token, emailVerificationExpires: expires, updatedAt: new Date() })
      .where(eq(users.id, userId));

    await emailService.sendEmailVerification(user.email, user.fullName ?? 'User', token, platform);
  }

  // ── Forgot password ───────────────────────────────────────────────────────
  async forgotPassword(dto: ForgotPasswordDto): Promise<void> {
    const [user] = await db
      .select()
      .from(users)
      .where(and(eq(users.email, dto.email), isNull(users.deletedAt)))
      .limit(1);

    // Always respond the same way — don't reveal if email exists
    if (!user || !user.isActive) return;

    const rawToken = generateSecureToken(32);
    const tokenHash = sha256(rawToken);
    const expires = new Date(Date.now() + config.passwordReset.expiresMinutes * 60 * 1000);

    await db
      .update(users)
      .set({ passwordResetTokenHash: tokenHash, passwordResetExpires: expires, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    const platform = user.hasBuyerAccess ? 'buyer' : user.hasSupplierAccess ? 'supplier' : user.hasFactoryAccess ? 'factory' : user.isPlatformAdmin ? 'admin' : 'onboarding';
    await emailService.sendPasswordReset(user.email, user.fullName ?? 'User', rawToken, platform);

    logger.info('Password reset requested', { userId: user.id });
  }

  // ── Reset password ────────────────────────────────────────────────────────
  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const tokenHash = sha256(dto.token);

    const [user] = await db
      .select()
      .from(users)
      .where(and(eq(users.passwordResetTokenHash, tokenHash), isNull(users.deletedAt)))
      .limit(1);

    if (!user) throw new AppError('Invalid or expired reset token', 400);

    if (user.passwordResetExpires && user.passwordResetExpires < new Date()) {
      throw new AppError('Reset token expired. Please request a new one.', 400);
    }

    const newHash = await hashPassword(dto.password);

    await db
      .update(users)
      .set({
        passwordHash: newHash,
        passwordResetTokenHash: null,
        passwordResetExpires: null,
        status: 'active',
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    // Revoke all sessions (security: new password = all sessions invalid)
    await sessionService.revokeAllSessions(user.id);

    logger.info('Password reset completed', { userId: user.id });
  }

  // ── Change password (authenticated) ──────────────────────────────────────
  async changePassword(userId: string, sessionId: string, dto: ChangePasswordDto): Promise<void> {
    const [user] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);

    if (!user || !user.passwordHash) throw new AppError('User not found', 404);

    const valid = await comparePassword(dto.currentPassword, user.passwordHash);
    if (!valid) throw new AppError('Current password is incorrect', 400);

    const newHash = await hashPassword(dto.newPassword);

    await db
      .update(users)
      .set({ passwordHash: newHash, updatedAt: new Date() })
      .where(eq(users.id, userId));

    // Revoke all sessions EXCEPT the current one
    await sessionService.revokeAllExcept(userId, sessionId);

    logger.info('Password changed', { userId });
  }

  // ── Update profile ────────────────────────────────────────────────────────
  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<object> {
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (dto.fullName !== undefined) updates.fullName = dto.fullName;
    if (dto.phone !== undefined) updates.phone = dto.phone;

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, userId))
      .returning();

    return this.sanitizeUser(updated);
  }

  // ── Get current user ──────────────────────────────────────────────────────
  async getMe(userId: string): Promise<object> {
    const [user] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);

    if (!user) throw new AppError('User not found', 404);
    return this.sanitizeUser(user);
  }

  // ── Strip sensitive fields ────────────────────────────────────────────────
  private sanitizeUser(user: typeof users.$inferSelect): object {
    const {
      passwordHash,
      passwordResetTokenHash,
      passwordResetExpires,
      emailVerificationToken,
      emailVerificationExpires,
      inviteToken,
      inviteTokenExpiresAt,
      twoFaSecret,
      ...safe
    } = user;
    return safe;
  }
}

export const authService = new AuthService();
