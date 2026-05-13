import { db } from '@db/index';
import { sessions } from '@db/schema';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '@utils/jwt';
import { sha256 } from '@utils/hash';
import { AppError, Platform, TokenPair } from '@apptypes/index';
import { eq, and, isNull, gt, desc } from 'drizzle-orm';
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
    const refreshExpiresMs = ms(config.jwt.refreshExpiresIn as string);
    const expiresAt = new Date(Date.now() + refreshExpiresMs);

    // Create session row (refreshTokenHash filled after we sign the JWT with the session id)
    const [session] = await db
      .insert(sessions)
      .values({
        userId: user.id,
        platform,
        refreshTokenHash: '',
        deviceInfo: meta.deviceInfo ?? {},
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
        expiresAt,
      })
      .returning();

    // Sign access token
    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      orgId: user.organizationId ?? null,
      platform,
      isPlatformAdmin: user.isPlatformAdmin,
      hasSellerAccess: user.hasSellerAccess,
      hasBuyerAccess: user.hasBuyerAccess,
      sessionId: session.id,
    });

    // Sign refresh JWT (binds to sessionId) and store its hash
    const refreshToken = signRefreshToken({
      sub: user.id,
      sessionId: session.id,
      platform,
    });
    const refreshTokenHash = sha256(refreshToken);

    await db
      .update(sessions)
      .set({ refreshTokenHash, updatedAt: new Date() })
      .where(eq(sessions.id, session.id));

    const accessExpiresMs = ms(config.jwt.accessExpiresIn as string);

    logger.info('Session created', { userId: user.id, platform, sessionId: session.id });

    return {
      accessToken,
      refreshToken,
      expiresIn: Math.floor(accessExpiresMs / 1000),
      tokenType: 'Bearer',
    };
  }

  // ── Rotate refresh token ─────────────────────────────────────────────────
  async rotateRefreshToken(rawRefreshToken: string, platform: Platform): Promise<TokenPair> {
    let payload;
    try {
      payload = verifyRefreshToken(rawRefreshToken);
    } catch {
      throw new AppError('Invalid refresh token', 401);
    }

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

    // Get user for claims
    const { users } = await import('@db/schema');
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
      hasBuyerAccess: user.hasBuyerAccess,
      sessionId: session.id,
    });

    const newRefreshToken = signRefreshToken({
      sub: user.id,
      sessionId: session.id,
      platform,
    });
    const newRefreshHash = sha256(newRefreshToken);
    const refreshExpiresMs = ms(config.jwt.refreshExpiresIn as string);
    const newExpiresAt = new Date(Date.now() + refreshExpiresMs);

    await db
      .update(sessions)
      .set({ refreshTokenHash: newRefreshHash, expiresAt: newExpiresAt, updatedAt: new Date() })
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
      .where(and(eq(sessions.userId, userId), eq(sessions.revoked, false)));

    // Re-activate the current session
    await db
      .update(sessions)
      .set({ revoked: false, updatedAt: new Date() })
      .where(eq(sessions.id, exceptSessionId));
  }
}

export const sessionService = new SessionService();
