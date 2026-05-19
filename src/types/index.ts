import { Request } from 'express';
import { AccessTokenPayload } from '@utils/jwt';

// ── Platform enum ────────────────────────────────────────────────────────────
export type Platform = 'buyer' | 'supplier' | 'factory' | 'admin' | 'warehouse' | 'onboarding';

// ── Org type enum ────────────────────────────────────────────────────────────
export type OrgType = 'buyer' | 'supplier' | 'factory' | 'internal' | 'warehouse';

// ── Org status enum ──────────────────────────────────────────────────────────
export type OrgStatus = 'active' | 'suspended' | 'closed';

// ── User status enum ─────────────────────────────────────────────────────────
export type UserStatus = 'active' | 'invited' | 'suspended' | 'pending_approval' | 'rejected';

// ── Account creation method ──────────────────────────────────────────────────
export type AccountCreationMethod = 'self_registered' | 'admin_created' | 'team_invite';

// ── Invite type ──────────────────────────────────────────────────────────────
export type InviteType = 'admin_invite' | 'team_invite';

// ── Invite status ────────────────────────────────────────────────────────────
export type InviteStatus = 'pending' | 'accepted' | 'expired' | 'revoked';

// ── Platform access ──────────────────────────────────────────────────────────
export type PlatformAccess = 'supplier' | 'factory' | 'buyer' | 'both' | 'warehouse';

// ── Warehouse user roles ──────────────────────────────────────────────────────
export type WarehouseUserRole = 'warehouse_manager' | 'warehouse_operator' | 'warehouse_viewer';

// ── Authenticated request ────────────────────────────────────────────────────
export interface AuthenticatedRequest extends Request {
  user: AccessTokenPayload;
  sessionId: string;
}

// ── Token pair returned after login / refresh ────────────────────────────────
export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number; // seconds
  tokenType: 'Bearer';
}

// ── Pagination query params ──────────────────────────────────────────────────
export interface PaginationQuery {
  page: number;
  limit: number;
}

// ── App error ────────────────────────────────────────────────────────────────
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;

  constructor(message: string, statusCode = 500, isOperational = true) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}
