import { z } from 'zod';

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password too long')
  .regex(/[A-Z]/, 'Must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Must contain at least one number')
  .regex(/[^A-Za-z0-9]/, 'Must contain at least one special character');

const phoneSchema = z
  .string()
  .regex(/^\+?[1-9]\d{9,14}$/, 'Invalid phone number format');

// ── Register ─────────────────────────────────────────────────────────────────
export const registerSchema = z.object({
  email: z.string().email('Invalid email address').toLowerCase().trim(),
  password: passwordSchema,
  fullName: z.string().min(2, 'Full name too short').max(255).trim(),
  phone: phoneSchema.optional(),
  platform: z.enum(['buyer', 'onboarding'], { message: 'Platform must be buyer or onboarding' }),
  orgName: z.string().min(2).max(255).trim().optional(),
  orgType: z.enum(['supplier', 'factory']).optional(),
});
export type RegisterDto = z.infer<typeof registerSchema>;

// ── Login ─────────────────────────────────────────────────────────────────────
export const loginSchema = z.object({
  email: z.string().email().toLowerCase().trim(),
  password: z.string().min(1, 'Password is required'),
  platform: z.enum(['buyer', 'supplier', 'factory', 'admin', 'warehouse', 'onboarding']),
  deviceInfo: z.record(z.unknown()).optional(),
});
export type LoginDto = z.infer<typeof loginSchema>;

// ── Refresh token ─────────────────────────────────────────────────────────────
// refreshToken comes from httpOnly cookie — only platform needed in body
export const refreshSchema = z.object({
  platform: z.enum(['buyer', 'supplier', 'factory', 'admin', 'warehouse', 'onboarding']),
});
export type RefreshDto = z.infer<typeof refreshSchema>;

// ── Forgot password ───────────────────────────────────────────────────────────
export const forgotPasswordSchema = z.object({
  email: z.string().email().toLowerCase().trim(),
});
export type ForgotPasswordDto = z.infer<typeof forgotPasswordSchema>;

// ── Reset password ────────────────────────────────────────────────────────────
export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  password: passwordSchema,
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
});
export type ResetPasswordDto = z.infer<typeof resetPasswordSchema>;

// ── Change password ───────────────────────────────────────────────────────────
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: passwordSchema,
  confirmPassword: z.string(),
}).refine((data) => data.newPassword === data.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
}).refine((data) => data.currentPassword !== data.newPassword, {
  message: 'New password must be different from current password',
  path: ['newPassword'],
});
export type ChangePasswordDto = z.infer<typeof changePasswordSchema>;

// ── Update profile ────────────────────────────────────────────────────────────
export const updateProfileSchema = z.object({
  fullName: z.string().min(2).max(255).trim().optional(),
  phone: phoneSchema.optional(),
});
export type UpdateProfileDto = z.infer<typeof updateProfileSchema>;

// ── Email verify ──────────────────────────────────────────────────────────────
export const verifyEmailSchema = z.object({
  token: z.string().min(1, 'Verification token is required'),
});
export type VerifyEmailDto = z.infer<typeof verifyEmailSchema>;

// ── 2FA verify ────────────────────────────────────────────────────────────────
export const verify2faSchema = z.object({
  code: z.string().length(6, 'TOTP code must be 6 digits').regex(/^\d+$/, 'Code must be numeric'),
});
export type Verify2faDto = z.infer<typeof verify2faSchema>;
