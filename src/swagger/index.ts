import swaggerJsdoc from 'swagger-jsdoc';
import { config } from '@config/index';

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Rafftar Auth Server API',
      version: '1.0.0',
      description: `
## Rafftar Authentication & Identity Service

This service owns all authentication, identity, session, OTP, invitation,
organization, and user management operations for the Rafftar platform.

### JWT Audience Strategy

Every access token carries an \`aud\` claim scoped to the platform:

| Platform | Audience Claim |
|----------|---------------|
| Buyer    | \`rafftar-buyer\` |
| Seller   | \`rafftar-seller\` |
| Admin    | \`rafftar-admin\` |
| Refresh tokens | \`rafftar-auth\` |

Other microservices verify the audience in the token before accepting it.
The SDK's \`requirePermission()\` middleware handles this automatically.

### Security Patterns
- All tokens/OTPs stored as **SHA-256 hashes only**
- Every token has a hard **\`expires_at\`**
- Per-platform session revocation (kill buyer sessions without touching seller)
- Explicit deny via \`permissions.granted=false\` overrides inheritance
- Soft delete only — users/orgs never hard-deleted (audit/legal)
      `,
      contact: {
        name: 'Rafftar Engineering',
        email: 'eng@rafftar.com',
      },
    },
    servers: [
      {
        url: `http://localhost:${config.port}/api/${config.apiVersion}`,
        description: 'Development server',
      },
      {
        url: `https://auth.rafftar.com/api/${config.apiVersion}`,
        description: 'Production server',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Access token (short-lived, platform-scoped audience)',
        },
      },
      schemas: {
        ApiResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean' },
            message: { type: 'string' },
            data: { type: 'object' },
          },
        },
        TokenPair: {
          type: 'object',
          properties: {
            accessToken: { type: 'string' },
            refreshToken: { type: 'string' },
            expiresIn: { type: 'integer', description: 'Seconds until access token expires' },
            tokenType: { type: 'string', example: 'Bearer' },
          },
        },
        User: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            email: { type: 'string' },
            fullName: { type: 'string' },
            phone: { type: 'string' },
            organizationId: { type: 'string', format: 'uuid' },
            status: { type: 'string', enum: ['active', 'invited', 'suspended'] },
            isActive: { type: 'boolean' },
            isEmailVerified: { type: 'boolean' },
            hasBuyerAccess: { type: 'boolean' },
            hasSellerAccess: { type: 'boolean' },
            isPlatformAdmin: { type: 'boolean' },
          },
        },
        Organization: {
          type: 'object',
          properties: {
            id: { type: 'string', format: 'uuid' },
            name: { type: 'string' },
            orgType: { type: 'string', enum: ['supplier', 'factory', 'buyer', 'internal', 'warehouse'] },
            status: { type: 'string', enum: ['active', 'suspended', 'closed'] },
            ownerUserId: { type: 'string', format: 'uuid' },
          },
        },
        ValidationError: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            message: { type: 'string', example: 'Validation failed' },
            errors: {
              type: 'object',
              additionalProperties: {
                type: 'array',
                items: { type: 'string' },
              },
            },
          },
        },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  apis: ['./src/controllers/*.ts'],
};

export const swaggerSpec = swaggerJsdoc(options);
