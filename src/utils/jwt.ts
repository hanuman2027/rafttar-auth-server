import jwt, { SignOptions, JwtPayload } from 'jsonwebtoken';
import { config } from '@config/index';
import { Platform } from '@apptypes/index';

// ── Audience mapping per platform ───────────────────────────────────────────
export function getAudienceForPlatform(platform: Platform): string {
  const map: Record<Platform, string> = {
    buyer:      config.jwt.audience.buyer,
    supplier:   config.jwt.audience.supplier,
    factory:    config.jwt.audience.factory,
    onboarding: config.jwt.audience.onboarding,
    admin:      config.jwt.audience.admin,
    warehouse:  config.jwt.audience.warehouse,
  };
  return map[platform];
}

// ── Access token payload ────────────────────────────────────────────────────
export interface AccessTokenPayload extends JwtPayload {
  sub: string;
  email: string;
  orgId: string | null;
  platform: Platform;
  isPlatformAdmin: boolean;
  hasSellerAccess: boolean;
  hasSupplierAccess: boolean;
  hasFactoryAccess: boolean;
  hasBuyerAccess: boolean;
  hasWarehouseAccess: boolean;
  hasOnboardingAccess: boolean;
  sessionId: string;
  aud: string | string[];
  iss: string;
}

// ── Refresh token payload ───────────────────────────────────────────────────
export interface RefreshTokenPayload extends JwtPayload {
  sub: string;        // user id
  sessionId: string;
  platform: Platform;
  aud: string | string[];
  iss: string;
}

// ── Sign access token ───────────────────────────────────────────────────────
export function signAccessToken(payload: Omit<AccessTokenPayload, 'iss' | 'aud' | 'iat' | 'exp'>): string {
  const audience = getAudienceForPlatform(payload.platform);
  const options: SignOptions = {
    expiresIn: config.jwt.accessExpiresIn as jwt.SignOptions['expiresIn'],
    issuer: config.jwt.issuer,
    audience,
  };
  return jwt.sign(payload, config.jwt.accessSecret, options);
}

// ── Sign refresh token ──────────────────────────────────────────────────────
export function signRefreshToken(payload: Omit<RefreshTokenPayload, 'iss' | 'aud' | 'iat' | 'exp'>): string {
  const options: SignOptions = {
    expiresIn: config.jwt.refreshExpiresIn as jwt.SignOptions['expiresIn'],
    issuer: config.jwt.issuer,
    audience: config.jwt.audience.refresh,
  };
  return jwt.sign(payload, config.jwt.refreshSecret, options);
}

// ── Verify access token ─────────────────────────────────────────────────────
export function verifyAccessToken(token: string, platform: Platform): AccessTokenPayload {
  const audience = getAudienceForPlatform(platform);
  return jwt.verify(token, config.jwt.accessSecret, {
    issuer: config.jwt.issuer,
    audience,
  }) as AccessTokenPayload;
}

// ── Verify refresh token ────────────────────────────────────────────────────
export function verifyRefreshToken(token: string): RefreshTokenPayload {
  return jwt.verify(token, config.jwt.refreshSecret, {
    issuer: config.jwt.issuer,
    audience: config.jwt.audience.refresh,
  }) as RefreshTokenPayload;
}

// ── Decode without verification (for logging only) ──────────────────────────
export function decodeToken(token: string): JwtPayload | null {
  return jwt.decode(token) as JwtPayload | null;
}
