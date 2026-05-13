import axios from 'axios';
import { config } from '@config/index';
import { logger } from '@utils/logger';
import { AppError } from '@apptypes/index';

interface AzmarqSendSmsPayload {
  to: string;
  message: string;
  senderId?: string;
}

interface AzmarqResponse {
  status: string;
  message: string;
  messageId?: string;
}

export class SmsService {
  private readonly client = axios.create({
    baseURL: config.azmarq.baseUrl,
    headers: {
      'Authorization': `Bearer ${config.azmarq.apiKey}`,
      'Content-Type': 'application/json',
    },
    timeout: 10000,
  });

  async sendSms(to: string, message: string): Promise<void> {
    const payload: AzmarqSendSmsPayload = {
      to: to.replace(/\s+/g, ''),
      message,
      senderId: config.azmarq.senderId,
    };

    try {
      const response = await this.client.post<AzmarqResponse>('/sms/send', payload);

      logger.info('SMS sent via Azmarq', {
        to: to.slice(0, 6) + '****',
        messageId: response.data.messageId,
        status: response.data.status,
      });
    } catch (err) {
      if (axios.isAxiosError(err)) {
        logger.error('Azmarq SMS send failed', {
          status: err.response?.status,
          data: err.response?.data,
          to: to.slice(0, 6) + '****',
        });
        throw new AppError('Failed to send SMS. Please try again.', 503);
      }
      throw err;
    }
  }

  async sendOtp(phone: string, otp: string): Promise<void> {
    const message = `Your Rafftar verification code is: ${otp}. Valid for ${config.otp.ttlSeconds / 60} minutes. Do not share with anyone.`;
    await this.sendSms(phone, message);
  }
}

export const smsService = new SmsService();
