import { Request, Response, NextFunction } from 'express';
import { rbacService } from '@services/rbac/rbac.service';
import { forbidden } from '@utils/response';
import { AuthenticatedRequest } from '@apptypes/index';
import { logger } from '@utils/logger';

interface RequirePermissionOptions {
  // The target resource's department (Gate 4)
  getDepartmentId?: (req: Request) => string | undefined;
  // The target user's ID (Gate 5 — manage-up prevention)
  getTargetUserId?: (req: Request) => string | undefined;
}

/**
 * requirePermission("orders", "write")
 *
 * Runs the full 5-gate check:
 *   Gate 1 — user active + session valid (handled by requireAuth before this)
 *   Gate 2 — role has (module, action) granted
 *   Gate 3 — org has module enabled
 *   Gate 4 — dept-scoped role matches resource dept
 *   Gate 5 — actor level <= target level (manage-up prevention)
 *
 * Platform admins (is_platform_admin = true) short-circuit all gates.
 */
export function requirePermission(
  moduleKey: string,
  actionKey: string,
  options: RequirePermissionOptions = {},
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const authReq = req as AuthenticatedRequest;
      const user = authReq.user;

      // Platform admin bypasses everything
      if (user.isPlatformAdmin) {
        return next();
      }

      const result = await rbacService.check({
        userId: user.sub,
        orgId: user.orgId,
        isPlatformAdmin: user.isPlatformAdmin,
        moduleKey,
        actionKey,
        resourceDepartmentId: options.getDepartmentId?.(req),
        targetUserId: options.getTargetUserId?.(req),
      });

      if (!result.allowed) {
        logger.warn('Permission denied', {
          userId: user.sub,
          moduleKey,
          actionKey,
          gate: result.gate,
          reason: result.reason,
        });
        forbidden(res, result.reason ?? 'Permission denied');
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
