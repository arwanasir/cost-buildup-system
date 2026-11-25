import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { DRIZZLE, DrizzleDB } from '@/db/db.token';
import * as schema from '@/db/schema';
import { PERMISSION_CATALOG, Permission, Role } from '@/auth/permissions';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';

function toRoleCode(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50);

  if (!/^[a-z][a-z0-9_]{1,48}$/.test(slug)) {
    throw new BadRequestException(
      'Role name must produce a valid code starting with a letter (at least 2 characters).',
    );
  }
  return slug;
}

@Injectable()
export class RolesService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async getPermissionCatalog() {
    const dbPerms = await this.db
      .select()
      .from(schema.permissions)
      .orderBy(asc(schema.permissions.module), asc(schema.permissions.code));

    const catalogIndex = new Map(
      PERMISSION_CATALOG.map((entry, idx) => [entry.code as string, { entry, idx }]),
    );

    const normalized = dbPerms.map((perm) => {
      const meta = catalogIndex.get(perm.code)?.entry;
      return {
        code: perm.code,
        module:
          perm.module && perm.module !== 'General'
            ? perm.module
            : (meta?.module ?? 'General'),
        label: perm.label || meta?.label || perm.code,
        description: perm.description || meta?.description || perm.code,
      };
    });

    normalized.sort((a, b) => {
      const idxA = catalogIndex.get(a.code)?.idx ?? Number.MAX_SAFE_INTEGER;
      const idxB = catalogIndex.get(b.code)?.idx ?? Number.MAX_SAFE_INTEGER;
      if (idxA !== idxB) return idxA - idxB;
      return a.code.localeCompare(b.code);
    });

    return normalized;
  }

  async findAllRoles() {
    const [allRoles, allRolePerms, userCounts] = await Promise.all([
      this.db
        .select()
        .from(schema.roles)
        .orderBy(desc(schema.roles.isSystem), asc(schema.roles.name)),
      this.db.select().from(schema.rolePermissions),
      this.db
        .select({
          roleCode: schema.users.role,
          count: sql<number>`count(*)::int`,
        })
        .from(schema.users)
        .groupBy(schema.users.role),
    ]);

    const permsByRole = new Map<string, string[]>();
    for (const row of allRolePerms) {
      const list = permsByRole.get(row.roleCode) ?? [];
      list.push(row.permissionCode);
      permsByRole.set(row.roleCode, list);
    }

    const countsByRole = new Map<string, number>();
    for (const row of userCounts) {
      countsByRole.set(row.roleCode, Number(row.count));
    }

    return allRoles.map((role) => ({
      ...role,
      permissions: (permsByRole.get(role.code) ?? []).sort(),
      userCount: countsByRole.get(role.code) ?? 0,
    }));
  }

  async findOneRole(code: string) {
    const [role] = await this.db
      .select()
      .from(schema.roles)
      .where(eq(schema.roles.code, code));

    if (!role) {
      throw new NotFoundException(`Role "${code}" not found`);
    }

    const [rolePerms, [userCountRow]] = await Promise.all([
      this.db
        .select()
        .from(schema.rolePermissions)
        .where(eq(schema.rolePermissions.roleCode, code)),
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.users)
        .where(eq(schema.users.role, code)),
    ]);

    return {
      ...role,
      permissions: rolePerms.map((p) => p.permissionCode).sort(),
      userCount: Number(userCountRow?.count ?? 0),
    };
  }

  private async validatePermissionsExist(permissionCodes: string[]) {
    const uniqueCodes = Array.from(new Set(permissionCodes));
    if (uniqueCodes.length === 0) return [];

    const existingPerms = await this.db
      .select({ code: schema.permissions.code })
      .from(schema.permissions);
    const validSet = new Set(existingPerms.map((p) => p.code));
    const invalid = uniqueCodes.filter((code) => !validSet.has(code));

    if (invalid.length > 0) {
      throw new BadRequestException(
        `Unknown permission code(s): ${invalid.join(', ')}`,
      );
    }

    return uniqueCodes;
  }

  async createRole(dto: CreateRoleDto) {
    const code = dto.code ? dto.code.trim().toLowerCase() : toRoleCode(dto.name);
    const [existing] = await this.db
      .select({ code: schema.roles.code })
      .from(schema.roles)
      .where(eq(schema.roles.code, code));

    if (existing) {
      throw new ConflictException(`Role with code "${code}" already exists`);
    }

    const validPerms = await this.validatePermissionsExist(dto.permissions ?? []);
    const now = new Date().toISOString();

    await this.db.transaction(async (tx) => {
      await tx.insert(schema.roles).values({
        code,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        isSystem: false,
        createdAt: now,
        updatedAt: now,
      });

      if (validPerms.length > 0) {
        await tx.insert(schema.rolePermissions).values(
          validPerms.map((permissionCode) => ({
            roleCode: code,
            permissionCode,
          })),
        );
      }
    });

    return this.findOneRole(code);
  }

  async updateRole(code: string, dto: UpdateRoleDto) {
    await this.findOneRole(code);

    const validPerms =
      dto.permissions !== undefined
        ? await this.validatePermissionsExist(dto.permissions)
        : undefined;

    if (
      code === Role.SYSTEM_ADMIN &&
      validPerms !== undefined &&
      !validPerms.includes(Permission.ADMIN_ALL)
    ) {
      throw new BadRequestException(
        'System Admin role must retain the "admin:all" permission.',
      );
    }

    const now = new Date().toISOString();

    await this.db.transaction(async (tx) => {
      const updates: Partial<typeof schema.roles.$inferInsert> = {
        updatedAt: now,
      };
      if (dto.name !== undefined) updates.name = dto.name.trim();
      if (dto.description !== undefined)
        updates.description = dto.description?.trim() || null;

      await tx
        .update(schema.roles)
        .set(updates)
        .where(eq(schema.roles.code, code));

      if (validPerms !== undefined) {
        await tx
          .delete(schema.rolePermissions)
          .where(eq(schema.rolePermissions.roleCode, code));

        if (validPerms.length > 0) {
          await tx.insert(schema.rolePermissions).values(
            validPerms.map((permissionCode) => ({
              roleCode: code,
              permissionCode,
            })),
          );
        }
      }
    });

    return this.findOneRole(code);
  }

  async updateRolePermissions(code: string, permissionCodes: string[]) {
    return this.updateRole(code, { permissions: permissionCodes });
  }

  async deleteRole(code: string) {
    const role = await this.findOneRole(code);

    if (role.isSystem) {
      throw new BadRequestException(
        'Built-in system roles cannot be deleted.',
      );
    }

    if (role.userCount > 0) {
      throw new BadRequestException(
        `Cannot delete role "${role.name}" while ${role.userCount} user(s) are assigned to it.`,
      );
    }

    await this.db.delete(schema.roles).where(eq(schema.roles.code, code));
    return { deleted: true, code };
  }
}
