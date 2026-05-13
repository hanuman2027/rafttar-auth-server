import rateLimit from 'express-rate-limit';
import { Request, Response } from 'express';
import { tooManyRequests } from '@utils/response';

const handler = (_req: Request, res: Response) => {
  tooManyRequests(res, 'Too many requests, please try again later');
};

// ── General API limiter (all routes) ────────────────────────────────────────
export const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  handler,
  skip: (req) => req.path === '/health',
});

// ── Strict login limiter ────────────────────────────────────────────────────
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler,
  keyGenerator: (req) => req.body?.email ?? req.ip ?? 'unknown',
});

// ── Register limiter ────────────────────────────────────────────────────────
export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler,
  keyGenerator: (req) => req.ip ?? 'unknown',
});

// ── OTP send limiter ────────────────────────────────────────────────────────
export const otpSendLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  handler,
  keyGenerator: (req) => req.body?.phone ?? req.ip ?? 'unknown',
});

// ── OTP verify limiter ──────────────────────────────────────────────────────
export const otpVerifyLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler,
  keyGenerator: (req) => req.body?.phone ?? req.ip ?? 'unknown',
});

// ── Password reset limiter ──────────────────────────────────────────────────
export const passwordResetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler,
  keyGenerator: (req) => req.body?.email ?? req.ip ?? 'unknown',
});

// ── Invite accept limiter ───────────────────────────────────────────────────
export const inviteAcceptLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler,
});

// ── Refresh token limiter ───────────────────────────────────────────────────
export const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  handler,
});
