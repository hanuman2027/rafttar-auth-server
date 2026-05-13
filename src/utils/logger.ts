import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import path from 'path';
import { config } from '@config/index';

const { combine, timestamp, printf, colorize, errors, json } = winston.format;

// ── Custom log format for dev console ──────────────────────────────────────
const devFormat = combine(
  timestamp({ format: 'HH:mm:ss' }),
  errors({ stack: true }),
  colorize({ level: true }),
  printf(({ level, message, timestamp, stack, service: _svc, ...meta }) => {
    const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
    return `${timestamp} ${level} ${stack ?? message}${metaStr}`;
  }),
);

// ── JSON format for production / log files ──────────────────────────────────
const prodFormat = combine(timestamp(), errors({ stack: true }), json());

// ── File transports (rotating) ──────────────────────────────────────────────
const fileTransport = (filename: string, level?: string) =>
  new DailyRotateFile({
    dirname: path.join(process.cwd(), config.logging.dir),
    filename: `${filename}-%DATE%.log`,
    datePattern: 'YYYY-MM-DD',
    zippedArchive: true,
    maxSize: '20m',
    maxFiles: '30d',
    format: prodFormat,
    ...(level ? { level } : {}),
  });

export const logger = winston.createLogger({
  level: config.logging.level,
  defaultMeta: { service: 'rafftar-auth' },
  transports: [
    // Error-only file
    fileTransport('error', 'error'),
    // All logs file
    fileTransport('combined'),
  ],
  exceptionHandlers: [fileTransport('exceptions')],
  rejectionHandlers: [fileTransport('rejections')],
});

// Add console transport in development
if (config.isDev) {
  logger.add(
    new winston.transports.Console({
      format: devFormat,
    }),
  );
} else {
  logger.add(
    new winston.transports.Console({
      format: prodFormat,
    }),
  );
}

// ── HTTP request logger stream (for Morgan) ─────────────────────────────────
export const morganStream = {
  write: (message: string) => logger.http(message.trim()),
};
