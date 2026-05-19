import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, decodeToken, AccessTokenPayload } from '@utils/jwt';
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

// ── Shared user + session validation ───────────────────────────────────────
// Runs user and session queries in parallel, validates status, returns both.
// Returns null and writes the error response itself when validation fails.
async function validateUserAndSession(
  payload: AccessTokenPayload,
  res: Response,
): Promise<{
  user: Pick<typeof users.$inferSelect, 'isActive' | 'status' | 'hasBuyerAccess' | 'hasSellerAccess' | 'hasWarehouseAccess' | 'hasSupplierAccess' | 'hasFactoryAccess' | 'hasOnboardingAccess' | 'isPlatformAdmin'>;
  sessionId: string;
} | null> {
  const now = new Date();

  const [userResult, sessionResult] = await Promise.all([
    db
      .select({
        isActive: users.isActive,
        status: users.status,
        hasBuyerAccess: users.hasBuyerAccess,
        hasSellerAccess: users.hasSellerAccess,
        hasWarehouseAccess: users.hasWarehouseAccess,
        hasSupplierAccess: users.hasSupplierAccess,
        hasFactoryAccess: users.hasFactoryAccess,
        hasOnboardingAccess: users.hasOnboardingAccess,
        isPlatformAdmin: users.isPlatformAdmin,
      })
      .from(users)
      .where(and(eq(users.id, payload.sub), isNull(users.deletedAt)))
      .limit(1),
    db
      .select({ id: sessions.id })
      .from(sessions)
      .where(
        and(
          eq(sessions.id, payload.sessionId),
          eq(sessions.userId, payload.sub),
          eq(sessions.revoked, false),
          gt(sessions.expiresAt, now),
        ),
      )
      .limit(1),
  ]);

  const user = userResult[0];
  const session = sessionResult[0];

  if (!user) { unauthorized(res, 'User not found'); return null; }
  if (!user.isActive) { forbidden(res, 'Account is deactivated'); return null; }
  if (user.status === 'suspended') { forbidden(res, 'Account is suspended'); return null; }
  if (!session) { unauthorized(res, 'Session expired or revoked'); return null; }

  return { user, sessionId: session.id };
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

      let payload: AccessTokenPayload;
      try {
        payload = verifyAccessToken(token, platform);
      } catch {
        unauthorized(res, 'Invalid or expired access token');
        return;
      }

      const result = await validateUserAndSession(payload, res);
      if (!result) return;

      const { user, sessionId } = result;

      // Platform-specific access checks
      if (platform === 'buyer' && !user.hasBuyerAccess && !user.isPlatformAdmin) {
        forbidden(res, 'No buyer platform access');
        return;
      }
      if (platform === 'supplier' && !user.hasSupplierAccess && !user.isPlatformAdmin) {
        forbidden(res, 'No supplier platform access');
        return;
      }
      if (platform === 'factory' && !user.hasFactoryAccess && !user.isPlatformAdmin) {
        forbidden(res, 'No factory platform access');
        return;
      }
      if (platform === 'onboarding' && !user.hasOnboardingAccess && !user.isPlatformAdmin) {
        forbidden(res, 'No onboarding access');
        return;
      }
      if (platform === 'admin' && !user.isPlatformAdmin) {
        forbidden(res, 'Admin access required');
        return;
      }
      if (platform === 'warehouse' && !user.hasWarehouseAccess && !user.isPlatformAdmin) {
        forbidden(res, 'No warehouse platform access');
        return;
      }

      (req as AuthenticatedRequest).user = payload;
      (req as AuthenticatedRequest).sessionId = sessionId;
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

// ── Any-platform auth (personal-account ops: logout, /me, password change) ──
// Decodes platform from token, then does full verification with that platform's
// audience. Skips platform-access checks — any authenticated user can call.
export function requireAnyAuth() {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = extractToken(req);
      if (!token) {
        unauthorized(res, 'No access token provided');
        return;
      }

      const decoded = decodeToken(token) as AccessTokenPayload | null;
      if (!decoded?.platform) {
        unauthorized(res, 'Invalid access token');
        return;
      }

      let payload: AccessTokenPayload;
      try {
        payload = verifyAccessToken(token, decoded.platform);
      } catch {
        unauthorized(res, 'Invalid or expired access token');
        return;
      }

      const result = await validateUserAndSession(payload, res);
      if (!result) return;

      (req as AuthenticatedRequest).user = payload;
      (req as AuthenticatedRequest).sessionId = result.sessionId;
      next();
    } catch (err) {
      logger.error('Auth middleware error', { error: (err as Error).message });
      next(err);
    }
  };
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
