import { db } from '@db/index';
import { invitations, users, organizations } from '@db/schema';
import { generateSecureToken, hashPassword } from '@utils/hash';
import { sessionService } from './session.service';
import { emailService } from './email.service';
import { AppError } from '@apptypes/index';
import { eq, and, isNull, desc, count } from 'drizzle-orm';
import { config } from '@config/index';
import { logger } from '@utils/logger';
import type { CreateInvitationDto, AcceptInvitationDto, ListInvitationsDto } from '@validators/invitation.validators';

export class InvitationService {
  // ── Create invitation ────────────────────────────────────────────────────
  async createInvitation(dto: CreateInvitationDto, invitedByUserId: string): Promise<object> {
    // Verify org exists
    const [org] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, dto.organizationId))
      .limit(1);

    if (!org) throw new AppError('Organization not found', 404);
    if (org.status !== 'active') throw new AppError('Organization is not active', 400);

    const token = generateSecureToken(40);
    const tokenExpiresAt = new Date(Date.now() + config.invite.expiresHours * 60 * 60 * 1000);

    const [invitation] = await db
      .insert(invitations)
      .values({
        token,
        tokenExpiresAt,
        invitedEmail: dto.invitedEmail,
        organizationId: dto.organizationId,
        invitedByUserId,
        inviteType: dto.inviteType,
        intendedRole: dto.intendedRole,
        forBusinessId: dto.forBusinessId,
        platformAccess: dto.platformAccess,
      })
      .returning();

    // Send invitation email
    const [inviter] = await db
      .select({ fullName: users.fullName })
      .from(users)
      .where(eq(users.id, invitedByUserId))
      .limit(1);

    const platform = dto.platformAccess === 'buyer' ? 'buyer' : dto.platformAccess === 'factory' ? 'factory' : 'supplier';
    emailService
      .sendInvitation(
        dto.invitedEmail,
        inviter?.fullName ?? 'A team member',
        org.name,
        token,
        platform,
      )
      .catch((err) => logger.error('Failed to send invitation email', { error: err.message }));

    logger.info('Invitation created', { invitationId: invitation.id, email: dto.invitedEmail });
    return invitation;
  }

  // ── Get invitation by token (public — for accept page) ──────────────────
  async getByToken(token: string): Promise<object> {
    const [invitation] = await db
      .select({
        id: invitations.id,
        invitedEmail: invitations.invitedEmail,
        inviteType: invitations.inviteType,
        intendedRole: invitations.intendedRole,
        platformAccess: invitations.platformAccess,
        status: invitations.status,
        tokenExpiresAt: invitations.tokenExpiresAt,
        organizationId: invitations.organizationId,
      })
      .from(invitations)
      .where(eq(invitations.token, token))
      .limit(1);

    if (!invitation) throw new AppError('Invitation not found', 404);
    if (invitation.status !== 'pending') throw new AppError(`Invitation is already ${invitation.status}`, 400);
    if (invitation.tokenExpiresAt < new Date()) throw new AppError('Invitation has expired', 400);

    return invitation;
  }

  // ── Accept invitation (8-step sequence from schema spec) ─────────────────
  async acceptInvitation(
    token: string,
    dto: AcceptInvitationDto,
    meta: { ip?: string; userAgent?: string },
  ): Promise<object> {
    // Step 1: Find by token
    const [invitation] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.token, token))
      .limit(1);

    if (!invitation) throw new AppError('Invitation not found', 404);

    // Step 2: Check expiry
    if (invitation.tokenExpiresAt < new Date()) throw new AppError('Invitation has expired', 400);

    // Step 3: Check status
    if (invitation.status !== 'pending') throw new AppError(`Invitation already ${invitation.status}`, 400);

    // Step 4: Email match (anti-hijack)
    if (invitation.invitedEmail.toLowerCase() !== dto.email.toLowerCase()) {
      throw new AppError('Email does not match the invitation', 403);
    }

    const passwordHash = await hashPassword(dto.password);

    // Step 5: Find or create user
    let [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, dto.email))
      .limit(1);

    if (user) {
      // Existing user — update password and activate
      await db
        .update(users)
        .set({
          passwordHash,
          status: 'active',
          isEmailVerified: true,
          fullName: dto.fullName ?? user.fullName,
          organizationId: user.organizationId ?? invitation.organizationId,
          hasBuyerAccess: invitation.platformAccess === 'buyer' || invitation.platformAccess === 'both' ? true : user.hasBuyerAccess,
          hasSupplierAccess: invitation.platformAccess === 'supplier' || invitation.platformAccess === 'both' ? true : user.hasSupplierAccess,
          hasFactoryAccess: invitation.platformAccess === 'factory' ? true : user.hasFactoryAccess,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));
    } else {
      // New user
      [user] = await db
        .insert(users)
        .values({
          email: dto.email,
          fullName: dto.fullName,
          passwordHash,
          status: 'active',
          isEmailVerified: true,
          organizationId: invitation.organizationId,
          hasBuyerAccess: invitation.platformAccess === 'buyer' || invitation.platformAccess === 'both',
          hasSupplierAccess: invitation.platformAccess === 'supplier' || invitation.platformAccess === 'both',
          hasFactoryAccess: invitation.platformAccess === 'factory',
          accountCreationMethod: invitation.inviteType === 'team_invite' ? 'team_invite' : 'admin_created',
          inviteIntendedRole: invitation.intendedRole,
        })
        .returning();
    }

    // Step 6: Update invitation
    await db
      .update(invitations)
      .set({
        status: 'accepted',
        acceptedAt: new Date(),
        resultingUserId: user.id,
        updatedAt: new Date(),
      })
      .where(eq(invitations.id, invitation.id));

    // Step 7: team_invite → supplier_team_members (stub — table created later)
    // await createTeamMember({ userId: user.id, businessId: invitation.forBusinessId, role: invitation.intendedRole });

    // Step 8: Issue session
    const platform = invitation.platformAccess === 'buyer' ? 'buyer' : invitation.platformAccess === 'factory' ? 'factory' : 'supplier';
    const tokens = await sessionService.createSession(user, platform, meta);

    logger.info('Invitation accepted', { invitationId: invitation.id, userId: user.id });

    return { ...tokens, user: { id: user.id, email: user.email, fullName: user.fullName } };
  }

  // ── Revoke invitation ─────────────────────────────────────────────────────
  async revokeInvitation(invitationId: string, revokedByUserId: string): Promise<void> {
    const [invitation] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.id, invitationId))
      .limit(1);

    if (!invitation) throw new AppError('Invitation not found', 404);
    if (invitation.status !== 'pending') throw new AppError('Only pending invitations can be revoked', 400);

    await db
      .update(invitations)
      .set({ status: 'revoked', updatedAt: new Date() })
      .where(eq(invitations.id, invitationId));

    logger.info('Invitation revoked', { invitationId, revokedBy: revokedByUserId });
  }

  // ── List invitations for org ──────────────────────────────────────────────
  async listInvitations(orgId: string, dto: ListInvitationsDto) {
    const conditions = [eq(invitations.organizationId, orgId)];
    if (dto.status) conditions.push(eq(invitations.status, dto.status));
    if (dto.inviteType) conditions.push(eq(invitations.inviteType, dto.inviteType));

    const offset = (dto.page - 1) * dto.limit;

    const [rows, [{ total }]] = await Promise.all([
      db
        .select()
        .from(invitations)
        .where(and(...conditions))
        .orderBy(desc(invitations.createdAt))
        .limit(dto.limit)
        .offset(offset),
      db.select({ total: count() }).from(invitations).where(and(...conditions)),
    ]);

    return { data: rows, total: Number(total), page: dto.page, limit: dto.limit };
  }
}

export const invitationService = new InvitationService();
