import { randomUUID } from 'crypto';
import { db } from '@db/index';
import { sessions, users } from '@db/schema';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '@utils/jwt';
import { sha256 } from '@utils/hash';
import { AppError, Platform, TokenPair } from '@apptypes/index';
import { eq, and, gt, desc, ne } from 'drizzle-orm';
import { config } from '@config/index';
import { logger } from '@utils/logger';
import ms from 'ms';
import type { User } from '@db/schema';

export class SessionService {
  // ── Create session + issue token pair ────────────────────────────────────
  async createSession(
    user: User,
    platform: Platform,
    meta: { ip?: string; userAgent?: string; deviceInfo?: Record<string, unknown> },
  ): Promise<TokenPair> {
    const sessionId = randomUUID();
    const refreshExpiresMs = ms(config.jwt.refreshExpiresIn as string);
    const accessExpiresMs = ms(config.jwt.accessExpiresIn as string);
    const expiresAt = new Date(Date.now() + refreshExpiresMs);

    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      orgId: user.organizationId ?? null,
      platform,
      isPlatformAdmin: user.isPlatformAdmin,
      hasSellerAccess: user.hasSellerAccess,
      hasSupplierAccess: user.hasSupplierAccess,
      hasFactoryAccess: user.hasFactoryAccess,
      hasBuyerAccess: user.hasBuyerAccess,
      hasWarehouseAccess: user.hasWarehouseAccess,
      hasOnboardingAccess: user.hasOnboardingAccess,
      sessionId,
    });

    const refreshToken = signRefreshToken({ sub: user.id, sessionId, platform });
    const refreshTokenHash = sha256(refreshToken);

    // Single insert — hash known before DB round-trip
    await db.insert(sessions).values({
      id: sessionId,
      userId: user.id,
      platform,
      refreshTokenHash,
      deviceInfo: meta.deviceInfo ?? {},
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
      expiresAt,
    });

    logger.info('Session created', { userId: user.id, platform, sessionId });

    return {
      accessToken,
      refreshToken,
      expiresIn: Math.floor(accessExpiresMs / 1000),
      tokenType: 'Bearer',
    };
  }

  // ── Rotate refresh token ─────────────────────────────────────────────────
  // Platform is derived from the verified JWT payload — not trusted from client body.
  async rotateRefreshToken(rawRefreshToken: string): Promise<TokenPair> {
    let payload;
    try {
      payload = verifyRefreshToken(rawRefreshToken);
    } catch {
      throw new AppError('Invalid refresh token', 401);
    }

    const platform = payload.platform as Platform;
    const incomingHash = sha256(rawRefreshToken);

    const [session] = await db
      .select()
      .from(sessions)
      .where(
        and(
          eq(sessions.id, payload.sessionId),
          eq(sessions.refreshTokenHash, incomingHash),
          eq(sessions.revoked, false),
          gt(sessions.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (!session) {
      throw new AppError('Session not found or expired. Please log in again.', 401);
    }

    // Guard against tampered platform claim (JWT platform vs DB-stored platform)
    if (session.platform !== platform) {
      throw new AppError('Platform mismatch', 401);
    }

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1);

    if (!user || !user.isActive) {
      throw new AppError('User account is no longer active', 401);
    }

    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      orgId: user.organizationId ?? null,
      platform,
      isPlatformAdmin: user.isPlatformAdmin,
      hasSellerAccess: user.hasSellerAccess,
      hasSupplierAccess: user.hasSupplierAccess,
      hasFactoryAccess: user.hasFactoryAccess,
      hasBuyerAccess: user.hasBuyerAccess,
      hasWarehouseAccess: user.hasWarehouseAccess,
      hasOnboardingAccess: user.hasOnboardingAccess,
      sessionId: session.id,
    });

    const newRefreshToken = signRefreshToken({ sub: user.id, sessionId: session.id, platform });
    const newRefreshHash = sha256(newRefreshToken);
    const refreshExpiresMs = ms(config.jwt.refreshExpiresIn as string);

    await db
      .update(sessions)
      .set({ refreshTokenHash: newRefreshHash, expiresAt: new Date(Date.now() + refreshExpiresMs), updatedAt: new Date() })
      .where(eq(sessions.id, session.id));

    const accessExpiresMs = ms(config.jwt.accessExpiresIn as string);

    return {
      accessToken,
      refreshToken: newRefreshToken,
      expiresIn: Math.floor(accessExpiresMs / 1000),
      tokenType: 'Bearer',
    };
  }

  // ── List sessions for user ────────────────────────────────────────────────
  async listUserSessions(userId: string, platform?: Platform) {
    const conditions = [
      eq(sessions.userId, userId),
      eq(sessions.revoked, false),
      gt(sessions.expiresAt, new Date()),
    ];
    if (platform) conditions.push(eq(sessions.platform, platform));

    return db
      .select({
        id: sessions.id,
        platform: sessions.platform,
        deviceInfo: sessions.deviceInfo,
        ipAddress: sessions.ipAddress,
        userAgent: sessions.userAgent,
        createdAt: sessions.createdAt,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .where(and(...conditions))
      .orderBy(desc(sessions.createdAt));
  }

  // ── Revoke single session ─────────────────────────────────────────────────
  async revokeSession(sessionId: string, userId: string): Promise<void> {
    const [session] = await db
      .select()
      .from(sessions)
      .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)))
      .limit(1);

    if (!session) throw new AppError('Session not found', 404);

    await db
      .update(sessions)
      .set({ revoked: true, updatedAt: new Date() })
      .where(eq(sessions.id, sessionId));

    logger.info('Session revoked', { sessionId, userId });
  }

  // ── Revoke all sessions for user (optional: scope to platform) ────────────
  async revokeAllSessions(userId: string, platform?: Platform): Promise<void> {
    const conditions = [eq(sessions.userId, userId)];
    if (platform) conditions.push(eq(sessions.platform, platform));

    await db
      .update(sessions)
      .set({ revoked: true, updatedAt: new Date() })
      .where(and(...conditions));

    logger.info('All sessions revoked', { userId, platform: platform ?? 'all' });
  }

  // ── Force-revoke on password change ──────────────────────────────────────
  async revokeAllExcept(userId: string, exceptSessionId: string): Promise<void> {
    await db
      .update(sessions)
      .set({ revoked: true, updatedAt: new Date() })
      .where(and(eq(sessions.userId, userId), ne(sessions.id, exceptSessionId)));
  }
}

export const sessionService = new SessionService();
