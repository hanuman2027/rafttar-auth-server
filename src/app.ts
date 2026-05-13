import 'reflect-metadata';
import 'express-async-errors';
import crypto from 'crypto';
import express, { Application, Request, Response } from 'express';
import { Server } from '@overnightjs/core';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import morgan from 'morgan';
import swaggerUi from 'swagger-ui-express';
import { config } from '@config/index';
import { logger, morganStream } from '@utils/logger';
import { globalLimiter } from '@middleware/rateLimiter.middleware';
import { errorHandler, notFoundHandler } from '@middleware/errorHandler.middleware';
import { swaggerSpec } from '@swagger/index';

// Auth controllers
import { AuthController } from '@controllers/AuthController';
import { OtpController } from '@controllers/OtpController';
import { SessionController } from '@controllers/SessionController';
import { InvitationController } from '@controllers/InvitationController';
import { OrganizationController } from '@controllers/OrganizationController';
import { UserController } from '@controllers/UserController';

// RBAC controllers
import { ModuleController } from '@controllers/ModuleController';
import { ActionController } from '@controllers/ActionController';
import { RoleController } from '@controllers/RoleController';
import { PermissionController } from '@controllers/PermissionController';
import { UserRoleController } from '@controllers/UserRoleController';
import { OrganizationModuleController } from '@controllers/OrganizationModuleController';

// Org structure controllers
import { DepartmentController } from '@controllers/DepartmentController';
import { TeamController } from '@controllers/TeamController';

export class App extends Server {
  constructor() {
    super(false);
    this.setupMiddleware();
    this.setupControllers();
    this.setupSwagger();
    this.setupHealthCheck();
    this.setupErrorHandlers();
  }

  private setupMiddleware(): void {
    // ── Security headers ──────────────────────────────────────────────────
    this.app.use(
      helmet({
        contentSecurityPolicy: {
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'"], // For Swagger UI
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", 'data:', 'https:'],
          },
        },
        crossOriginEmbedderPolicy: false,
      }),
    );

    // ── CORS ──────────────────────────────────────────────────────────────
    this.app.use(
      cors({
        origin: (origin, callback) => {
          if (!origin || config.cors.allowedOrigins.includes(origin)) {
            callback(null, true);
          } else {
            callback(new Error(`CORS: origin ${origin} not allowed`));
          }
        },
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
        exposedHeaders: ['X-Request-ID'],
      }),
    );

    // ── Body parsing ──────────────────────────────────────────────────────
    this.app.use(express.json({ limit: '1mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '1mb' }));

    // ── Cookie parsing ────────────────────────────────────────────────────
    this.app.use(cookieParser());

    // ── Compression ───────────────────────────────────────────────────────
    this.app.use(compression());

    // ── Request ID ────────────────────────────────────────────────────────
    this.app.use((req: Request, res: Response, next) => {
      const requestId = req.headers['x-request-id'] ?? crypto.randomUUID();
      res.setHeader('X-Request-ID', requestId);
      next();
    });

    // ── HTTP logging ──────────────────────────────────────────────────────
    this.app.use(
      morgan(config.isDev ? 'dev' : 'combined', { stream: morganStream }),
    );

    // ── Global rate limiter ───────────────────────────────────────────────
    this.app.use(globalLimiter);

    // ── Trust proxy (behind nginx/load balancer) ──────────────────────────
    this.app.set('trust proxy', 1);
  }

  private setupControllers(): void {
    super.addControllers([
      // Auth & identity
      new AuthController(),
      new OtpController(),
      new SessionController(),
      new InvitationController(),
      new OrganizationController(),
      new UserController(),
      // RBAC & authorization
      new ModuleController(),
      new ActionController(),
      new RoleController(),
      new PermissionController(),
      new UserRoleController(),
      new OrganizationModuleController(),
      // Org structure
      new DepartmentController(),
      new TeamController(),
    ]);
    logger.info('Controllers registered under /api/v1');
  }

  private setupSwagger(): void {
    const swaggerPath = `/api/${config.apiVersion}/docs`;
    this.app.use(swaggerPath, swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
      explorer: true,
      customSiteTitle: 'Rafftar Auth API',
      swaggerOptions: {
        persistAuthorization: true,
        displayRequestDuration: true,
        docExpansion: 'list',
        filter: true,
        showExtensions: true,
      },
    }));

    // Expose raw spec
    this.app.get(`/api/${config.apiVersion}/docs.json`, (_req, res) => {
      res.json(swaggerSpec);
    });

    logger.info(`Swagger UI available at ${swaggerPath}`);
  }

  private setupHealthCheck(): void {
    this.app.get('/health', (_req, res) => {
      res.json({
        status: 'ok',
        service: 'rafftar-auth-server',
        timestamp: new Date().toISOString(),
        version: process.env.npm_package_version ?? '1.0.0',
        env: config.env,
      });
    });
  }

  private setupErrorHandlers(): void {
    this.app.use(notFoundHandler);
    this.app.use(errorHandler);
  }

  public getApp(): Application {
    return this.app;
  }
}
