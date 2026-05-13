import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const SALT_ROUNDS = 12;

// ── Password hashing ────────────────────────────────────────────────────────
export async function hashPassword(plaintext: string): Promise<string> {
  return bcrypt.hash(plaintext, SALT_ROUNDS);
}

export async function comparePassword(plaintext: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plaintext, hash);
}

// ── SHA-256 hashing (tokens, OTPs, refresh tokens) ──────────────────────────
export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

// ── Secure random token (hex) ────────────────────────────────────────────────
export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

// ── 6-digit numeric OTP ─────────────────────────────────────────────────────
export function generateOtp(): string {
  const num = crypto.randomInt(100000, 999999);
  return num.toString();
}
