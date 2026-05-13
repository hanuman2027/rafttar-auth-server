import 'reflect-metadata';
import { Request, Response } from 'express';
import { Controller, Post, Middleware } from '@overnightjs/core';
import { otpService } from '@services/otp.service';
import { validate } from '@middleware/validate.middleware';
import { otpSendLimiter, otpVerifyLimiter } from '@middleware/rateLimiter.middleware';
import { sendOtpSchema, verifyOtpSchema } from '@validators/otp.validators';
import { ok } from '@utils/response';

/**
 * @swagger
 * tags:
 *   name: OTP
 *   description: Phone OTP send and verify
 */
@Controller('api/v1/otp')
export class OtpController {

  /**
   * @swagger
   * /otp/send:
   *   post:
   *     summary: Send OTP to phone number
   *     tags: [OTP]
   *     description: |
   *       Sends a 6-digit OTP via SMS (Azmarq). No FK to users — works before user account exists.
   *       TTL is 120 seconds. Max 10 wrong attempts before OTP is locked.
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [phone]
   *             properties:
   *               phone:
   *                 type: string
   *                 example: "+919876543210"
   *               purpose:
   *                 type: string
   *                 enum: [registration, login, phone_verify, password_reset]
   *     responses:
   *       200:
   *         description: OTP sent successfully
   *       429:
   *         description: Too many OTP requests
   */
  @Post('send')
  @Middleware([otpSendLimiter, validate(sendOtpSchema)])
  async sendOtp(req: Request, res: Response): Promise<void> {
    await otpService.sendOtp(req.body.phone);
    ok(res, 'OTP sent successfully');
  }

  /**
   * @swagger
   * /otp/verify:
   *   post:
   *     summary: Verify OTP for a phone number
   *     tags: [OTP]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [phone, otp]
   *             properties:
   *               phone:
   *                 type: string
   *               otp:
   *                 type: string
   *                 minLength: 6
   *                 maxLength: 6
   *     responses:
   *       200:
   *         description: OTP verified
   *       400:
   *         description: Invalid, expired, or locked OTP
   */
  @Post('verify')
  @Middleware([otpVerifyLimiter, validate(verifyOtpSchema)])
  async verifyOtp(req: Request, res: Response): Promise<void> {
    await otpService.verifyOtp(req.body.phone, req.body.otp);
    ok(res, 'OTP verified successfully', { verified: true });
  }
}
