import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '@utils/jwt';
import { unauthorized, forbidden } from '@utils/response';
import { AuthenticatedRequest, Platform, AppError } from '@apptypes/index';
import { db } from '@db/index';
import { users, sessions } from '@db/schema';
import { eq, and, isNull, gt } from 'drizzle-orm';
import { logger } from '@utils/logger';

// ── Extract access token ────────────────────────────────────────────────────
// Browser clients: httpOnly cookie. SDK / server-to-server: Authorization header fallback.
function extractToken(req: Request): string | null {
  if (req.cookies?.accessToken) return req.cookies.accessToken as string;
  const auth = req.headers.authorization;
  if (auth?.startsWith('Bearer ')) return auth.slice(7);
  return null;
}

// ── Core auth middleware factory ────────────────────────────────────────────
export function requireAuth(platform: Platform) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = extractToken(req);
      if (!token) {
        unauthorized(res, 'No access token provided');
        return;
      }

      // Verify JWT signature + audience + expiry
      let payload;
      try {
        payload = verifyAccessToken(token, platform);
      } catch {
        unauthorized(res, 'Invalid or expired access token');
        return;
      }

      // Load user from DB — ensure they still exist and are active
      const [user] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, payload.sub), isNull(users.deletedAt)))
        .limit(1);

      if (!user) {
        unauthorized(res, 'User not found');
        return;
      }

      if (!user.isActive) {
        forbidden(res, 'Account is deactivated');
        return;
      }

      if (user.status === 'suspended') {
        forbidden(res, 'Account is suspended');
        return;
      }

      // Validate session still exists and is not revoked
      const [session] = await db
        .select()
        .from(sessions)
        .where(
          and(
            eq(sessions.id, payload.sessionId),
            eq(sessions.userId, payload.sub),
            eq(sessions.revoked, false),
            gt(sessions.expiresAt, new Date()),
          ),
        )
        .limit(1);

      if (!session) {
        unauthorized(res, 'Session expired or revoked');
        return;
      }

      // Platform-specific access checks
      if (platform === 'buyer' && !user.hasBuyerAccess && !user.isPlatformAdmin) {
        forbidden(res, 'No buyer platform access');
        return;
      }

      if (platform === 'seller' && !user.hasSellerAccess && !user.isPlatformAdmin) {
        forbidden(res, 'No seller platform access');
        return;
      }

      if (platform === 'admin' && !user.isPlatformAdmin) {
        forbidden(res, 'Admin access required');
        return;
      }

      // Attach to request
      (req as AuthenticatedRequest).user = payload;
      (req as AuthenticatedRequest).sessionId = session.id;

      next();
    } catch (err) {
      logger.error('Auth middleware error', { error: (err as Error).message });
      next(err);
    }
  };
}

// ── Platform admin guard ────────────────────────────────────────────────────
export function requirePlatformAdmin(req: Request, res: Response, next: NextFunction): void {
  const authReq = req as AuthenticatedRequest;
  if (!authReq.user?.isPlatformAdmin) {
    forbidden(res, 'Platform admin access required');
    return;
  }
  next();
}

// ── Optional auth (attaches user if token present, doesn't fail if not) ────
export function optionalAuth(platform: Platform) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const token = extractToken(req);
    if (!token) return next();

    try {
      const payload = verifyAccessToken(token, platform);
      (req as AuthenticatedRequest).user = payload;
    } catch {
      // Ignore invalid token in optional mode
    }
    next();
  };
}
