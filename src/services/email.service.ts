import nodemailer, { Transporter } from 'nodemailer';
import { config } from '@config/index';
import { logger } from '@utils/logger';
import { AppError } from '@apptypes/index';

export class EmailService {
  private transporter: Transporter;

  constructor() {
    this.transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: {
        user: config.smtp.user,
        pass: config.smtp.pass,
      },
    });
  }

  private async send(to: string, subject: string, html: string): Promise<void> {
    try {
      const info = await this.transporter.sendMail({
        from: config.smtp.from,
        to,
        subject,
        html,
      });
      logger.info('Email sent', { messageId: info.messageId, to, subject });
    } catch (err) {
      logger.error('Email send failed', { error: (err as Error).message, to, subject });
      throw new AppError('Failed to send email', 503);
    }
  }

  async sendEmailVerification(to: string, fullName: string, token: string, platform: 'buyer' | 'onboarding'): Promise<void> {
    const baseUrl = platform === 'buyer' ? config.appUrls.buyer : config.appUrls.onboarding;
    const verifyUrl = `${baseUrl}/verify-email?token=${token}`;

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Verify your email address</h2>
        <p>Hi ${fullName},</p>
        <p>Please click the button below to verify your email address.</p>
        <a href="${verifyUrl}" style="background:#2563eb;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;display:inline-block;margin:16px 0;">
          Verify Email
        </a>
        <p>Or copy this link: <a href="${verifyUrl}">${verifyUrl}</a></p>
        <p>This link expires in 24 hours.</p>
        <p>If you didn't create an account, please ignore this email.</p>
        <hr/>
        <p style="color:#666;font-size:12px;">Rafftar &mdash; B2B Commerce Platform</p>
      </div>
    `;

    await this.send(to, 'Verify your Rafftar email address', html);
  }

  async sendPasswordReset(to: string, fullName: string, token: string, platform: 'buyer' | 'supplier' | 'factory' | 'admin' | 'onboarding'): Promise<void> {
    const baseUrlMap = { buyer: config.appUrls.buyer, supplier: config.appUrls.supplier, factory: config.appUrls.factory, admin: config.appUrls.admin, onboarding: config.appUrls.onboarding };
    const resetUrl = `${baseUrlMap[platform]}/reset-password?token=${token}`;

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Reset your password</h2>
        <p>Hi ${fullName},</p>
        <p>You requested a password reset. Click the button below to set a new password.</p>
        <a href="${resetUrl}" style="background:#dc2626;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;display:inline-block;margin:16px 0;">
          Reset Password
        </a>
        <p>Or copy this link: <a href="${resetUrl}">${resetUrl}</a></p>
        <p>This link expires in ${config.passwordReset.expiresMinutes} minutes.</p>
        <p>If you didn't request this, please ignore this email and your password remains unchanged.</p>
        <hr/>
        <p style="color:#666;font-size:12px;">Rafftar &mdash; B2B Commerce Platform</p>
      </div>
    `;

    await this.send(to, 'Reset your Rafftar password', html);
  }

  async sendInvitation(to: string, invitedBy: string, orgName: string, token: string, platform: 'buyer' | 'supplier' | 'factory'): Promise<void> {
    const baseUrl = platform === 'buyer' ? config.appUrls.buyer : platform === 'supplier' ? config.appUrls.supplier : config.appUrls.factory;
    const acceptUrl = `${baseUrl}/accept-invite?token=${token}`;

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>You've been invited to join ${orgName} on Rafftar</h2>
        <p>Hi,</p>
        <p><strong>${invitedBy}</strong> has invited you to join <strong>${orgName}</strong> on the Rafftar ${platform} platform.</p>
        <a href="${acceptUrl}" style="background:#16a34a;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;display:inline-block;margin:16px 0;">
          Accept Invitation
        </a>
        <p>Or copy this link: <a href="${acceptUrl}">${acceptUrl}</a></p>
        <p>This invitation expires in ${config.invite.expiresHours} hours.</p>
        <hr/>
        <p style="color:#666;font-size:12px;">Rafftar &mdash; B2B Commerce Platform</p>
      </div>
    `;

    await this.send(to, `You've been invited to join ${orgName} on Rafftar`, html);
  }

  async sendWelcome(to: string, fullName: string): Promise<void> {
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Welcome to Rafftar, ${fullName}!</h2>
        <p>Your account has been successfully created. You're all set to start using Rafftar.</p>
        <hr/>
        <p style="color:#666;font-size:12px;">Rafftar &mdash; B2B Commerce Platform</p>
      </div>
    `;
    await this.send(to, 'Welcome to Rafftar!', html);
  }
}

export const emailService = new EmailService();
