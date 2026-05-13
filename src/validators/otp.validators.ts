import { z } from 'zod';

const phoneSchema = z.string().regex(/^\+?[1-9]\d{9,14}$/, 'Invalid phone number format');

export const sendOtpSchema = z.object({
  phone: phoneSchema,
  purpose: z.enum(['registration', 'login', 'phone_verify', 'password_reset']).optional(),
});
export type SendOtpDto = z.infer<typeof sendOtpSchema>;

export const verifyOtpSchema = z.object({
  phone: phoneSchema,
  otp: z.string().length(6, 'OTP must be exactly 6 digits').regex(/^\d+$/, 'OTP must be numeric'),
});
export type VerifyOtpDto = z.infer<typeof verifyOtpSchema>;
