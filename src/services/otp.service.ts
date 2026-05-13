import { db } from '@db/index';
import { otpChallenges } from '@db/schema';
import { generateOtp, sha256 } from '@utils/hash';
import { smsService } from './sms.service';
import { config } from '@config/index';
import { AppError } from '@apptypes/index';
import { eq, and, isNull, desc } from 'drizzle-orm';
import { logger } from '@utils/logger';

export class OtpService {
  // ── Send OTP ─────────────────────────────────────────────────────────────
  async sendOtp(phone: string): Promise<void> {
    const otp = generateOtp();
    const otpHash = sha256(otp);
    const expiresAt = new Date(Date.now() + config.otp.ttlSeconds * 1000);

    await db.insert(otpChallenges).values({
      phone,
      otpHash,
      expiresAt,
    });

    await smsService.sendOtp(phone, otp);

    logger.info('OTP sent', { phone: phone.slice(0, 6) + '****' });
  }

  // ── Verify OTP ────────────────────────────────────────────────────────────
  async verifyOtp(phone: string, otp: string): Promise<boolean> {
    const now = new Date();
    const otpHash = sha256(otp);

    // Get latest unconsumed OTP for this phone
    const [challenge] = await db
      .select()
      .from(otpChallenges)
      .where(and(eq(otpChallenges.phone, phone), isNull(otpChallenges.consumedAt)))
      .orderBy(desc(otpChallenges.createdAt))
      .limit(1);

    if (!challenge) {
      throw new AppError('No pending OTP found for this phone', 400);
    }

    // Check expiry
    if (challenge.expiresAt < now) {
      throw new AppError('OTP has expired. Please request a new one.', 400);
    }

    // Check attempt count
    if (challenge.attempts >= config.otp.maxAttempts) {
      throw new AppError('Too many failed attempts. Please request a new OTP.', 400);
    }

    // Wrong OTP — increment attempts
    if (challenge.otpHash !== otpHash) {
      await db
        .update(otpChallenges)
        .set({ attempts: challenge.attempts + 1 })
        .where(eq(otpChallenges.id, challenge.id));

      const remaining = config.otp.maxAttempts - challenge.attempts - 1;
      throw new AppError(`Invalid OTP. ${remaining} attempts remaining.`, 400);
    }

    // Mark as consumed
    await db
      .update(otpChallenges)
      .set({ consumedAt: now })
      .where(eq(otpChallenges.id, challenge.id));

    logger.info('OTP verified', { phone: phone.slice(0, 6) + '****' });
    return true;
  }

  // ── Cleanup expired OTPs (call via cron) ─────────────────────────────────
  async cleanupExpired(): Promise<void> {
    const now = new Date();
    await db
      .delete(otpChallenges)
      .where(and(
        eq(otpChallenges.consumedAt, now), // consumed ones older than now
      ));
  }
}

export const otpService = new OtpService();
