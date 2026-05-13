import { db } from '@db/index';
import { teams, teamMembersJunction } from '@db/schema';
import { eq, and, isNull } from 'drizzle-orm';
import { AppError } from '@apptypes/index';
import { logger } from '@utils/logger';

export interface CreateTeamDto {
  name: string;
  description?: string;
  teamType: 'functional' | 'project' | 'cross_dept';
  departmentId?: string;
  leadUserId?: string;
}

export interface UpdateTeamDto {
  name?: string;
  description?: string;
  leadUserId?: string | null;
  isActive?: boolean;
}

export interface AddMemberDto {
  userId: string;
  roleInTeam: 'lead' | 'member' | 'observer';
}

export interface ListTeamsOptions {
  teamType?: 'functional' | 'project' | 'cross_dept';
  departmentId?: string;
  isActive?: boolean;
}

export interface ListMembersOptions {
  includeRemoved?: boolean;
}

export class TeamService {
  // ── Create ──────────────────────────────────────────────────────────────────
  async create(orgId: string, dto: CreateTeamDto, actorId: string) {
    // cross_dept teams cannot have a department_id
    if (dto.teamType === 'cross_dept' && dto.departmentId) {
      throw new AppError('cross_dept teams cannot be scoped to a single department', 400);
    }

    const [created] = await db
      .insert(teams)
      .values({
        organization_id: orgId,
        name: dto.name,
        description: dto.description ?? null,
        team_type: dto.teamType,
        department_id: dto.departmentId ?? null,
        lead_user_id: dto.leadUserId ?? null,
        created_by_user_id: actorId,
        is_active: true,
      })
      .returning();

    // If a lead was specified, auto-add them as a 'lead' member
    if (dto.leadUserId) {
      await db.insert(teamMembersJunction).values({
        team_id: created.id,
        user_id: dto.leadUserId,
        role_in_team: 'lead',
        added_by_user_id: actorId,
      }).onConflictDoNothing();
    }

    logger.info('Team created', { id: created.id, orgId, name: dto.name, actorId });
    return created;
  }

  // ── List ────────────────────────────────────────────────────────────────────
  async list(orgId: string, options: ListTeamsOptions = {}) {
    const conditions: ReturnType<typeof eq>[] = [
      eq(teams.organization_id, orgId),
    ];

    if (options.teamType) {
      conditions.push(eq(teams.team_type, options.teamType));
    }
    if (options.departmentId) {
      conditions.push(eq(teams.department_id, options.departmentId));
    }
    if (options.isActive !== undefined) {
      conditions.push(eq(teams.is_active, options.isActive));
    }

    return db
      .select()
      .from(teams)
      .where(and(...conditions))
      .orderBy(teams.name);
  }

  // ── Get by ID ───────────────────────────────────────────────────────────────
  async getById(teamId: string, orgId: string) {
    const [team] = await db
      .select()
      .from(teams)
      .where(
        and(
          eq(teams.id, teamId),
          eq(teams.organization_id, orgId),
        ),
      )
      .limit(1);

    if (!team) throw new AppError('Team not found', 404);
    return team;
  }

  // ── Update ──────────────────────────────────────────────────────────────────
  async update(teamId: string, orgId: string, dto: UpdateTeamDto, actorId: string) {
    await this.getById(teamId, orgId);

    const updatePayload: Partial<typeof teams.$inferInsert> = {
      updated_at: new Date(),
    };
    if (dto.name !== undefined) updatePayload.name = dto.name;
    if (dto.description !== undefined) updatePayload.description = dto.description;
    if (dto.leadUserId !== undefined) updatePayload.lead_user_id = dto.leadUserId;
    if (dto.isActive !== undefined) updatePayload.is_active = dto.isActive;

    const [updated] = await db
      .update(teams)
      .set(updatePayload)
      .where(eq(teams.id, teamId))
      .returning();

    logger.info('Team updated', { teamId, actorId });
    return updated;
  }

  // ── Archive (soft-deactivate) ────────────────────────────────────────────────
  async archive(teamId: string, orgId: string, actorId: string) {
    await this.getById(teamId, orgId);
    const [updated] = await db
      .update(teams)
      .set({ is_active: false, updated_at: new Date() })
      .where(eq(teams.id, teamId))
      .returning();
    logger.info('Team archived', { teamId, actorId });
    return updated;
  }

  // ── Add member ───────────────────────────────────────────────────────────────
  async addMember(teamId: string, orgId: string, dto: AddMemberDto, actorId: string) {
    await this.getById(teamId, orgId);

    // Check for existing active membership
    const [existing] = await db
      .select()
      .from(teamMembersJunction)
      .where(
        and(
          eq(teamMembersJunction.team_id, teamId),
          eq(teamMembersJunction.user_id, dto.userId),
          isNull(teamMembersJunction.removed_at),
        ),
      )
      .limit(1);

    if (existing) {
      throw new AppError('User is already an active member of this team', 409);
    }

    const [membership] = await db
      .insert(teamMembersJunction)
      .values({
        team_id: teamId,
        user_id: dto.userId,
        role_in_team: dto.roleInTeam,
        added_by_user_id: actorId,
      })
      .returning();

    // If adding as lead, update teams.lead_user_id too
    if (dto.roleInTeam === 'lead') {
      await db
        .update(teams)
        .set({ lead_user_id: dto.userId, updated_at: new Date() })
        .where(eq(teams.id, teamId));
    }

    logger.info('Team member added', { teamId, userId: dto.userId, roleInTeam: dto.roleInTeam, actorId });
    return membership;
  }

  // ── Remove member (soft) ─────────────────────────────────────────────────────
  async removeMember(teamId: string, orgId: string, userId: string, actorId: string) {
    await this.getById(teamId, orgId);

    const [membership] = await db
      .select()
      .from(teamMembersJunction)
      .where(
        and(
          eq(teamMembersJunction.team_id, teamId),
          eq(teamMembersJunction.user_id, userId),
          isNull(teamMembersJunction.removed_at),
        ),
      )
      .limit(1);

    if (!membership) throw new AppError('User is not an active member of this team', 404);

    await db
      .update(teamMembersJunction)
      .set({ removed_at: new Date() })
      .where(eq(teamMembersJunction.id, membership.id));

    logger.info('Team member removed', { teamId, userId, actorId });
    return { id: membership.id, removedAt: new Date() };
  }

  // ── List members ─────────────────────────────────────────────────────────────
  async listMembers(teamId: string, orgId: string, options: ListMembersOptions = {}) {
    await this.getById(teamId, orgId);

    const conditions = [eq(teamMembersJunction.team_id, teamId)];
    if (!options.includeRemoved) {
      conditions.push(isNull(teamMembersJunction.removed_at));
    }

    return db
      .select()
      .from(teamMembersJunction)
      .where(and(...conditions))
      .orderBy(teamMembersJunction.added_at);
  }
}

export const teamService = new TeamService();
