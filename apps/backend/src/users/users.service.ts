import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { DRIZZLE, DrizzleDB } from '@/db/db.token';
import * as schema from '@/db/schema';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import * as bcrypt from 'bcrypt';
import { randomInt } from 'crypto';
import { eq } from 'drizzle-orm';

@Injectable()
export class UsersService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  private async assertValidRole(roleCode: string) {
    const [role] = await this.db
      .select()
      .from(schema.roles)
      .where(eq(schema.roles.code, roleCode));
    if (!role) {
      throw new BadRequestException(`Role "${roleCode}" does not exist`);
    }
    return role;
  }

  async create(createUserDto: CreateUserDto) {
    const existingUser = await this.db.query.users.findFirst({
      where: eq(schema.users.email, createUserDto.email),
    });

    if (existingUser) {
      throw new ConflictException('Email already in use');
    }

    const roleRecord = await this.assertValidRole(createUserDto.role);

    // Never fall back to a shared, guessable default: generate a one-off
    // temporary password and hand it back once to the administrator.
    const generatedPassword = createUserDto.temporaryPassword
      ? null
      : this.generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(
      createUserDto.temporaryPassword || (generatedPassword as string),
      10,
    );

    const [user] = await this.db
      .insert(schema.users)
      .values({
        email: createUserDto.email,
        fullName: createUserDto.fullName,
        role: roleRecord.code,
        department: createUserDto.department,
        preferredLanguage: (createUserDto.preferredLanguage ||
          'en') as (typeof schema.users.$inferInsert)['preferredLanguage'],
        telegramChatId: createUserDto.telegramChatId || null,
        passwordHash,
        mustChangePassword: true,
        isActive: true,
      })
      .returning();

    const rolePerms = await this.db
      .select({ permissionCode: schema.rolePermissions.permissionCode })
      .from(schema.rolePermissions)
      .where(eq(schema.rolePermissions.roleCode, roleRecord.code));

    const { passwordHash: _, ...result } = user;
    return {
      ...result,
      roleName: roleRecord.name,
      permissions: rolePerms.map((p) => p.permissionCode).sort(),
      ...(generatedPassword ? { temporaryPassword: generatedPassword } : {}),
    };
  }

  private generateTemporaryPassword(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    let out = '';
    for (let i = 0; i < 12; i++) out += chars[randomInt(chars.length)];
    return `${out}!7`;
  }

  async findAll() {
    const [users, allRoles, allRolePerms] = await Promise.all([
      this.db.query.users.findMany(),
      this.db.select().from(schema.roles),
      this.db.select().from(schema.rolePermissions),
    ]);

    const roleNameMap = new Map(allRoles.map((r) => [r.code, r.name]));
    const permsByRole = new Map<string, string[]>();
    for (const row of allRolePerms) {
      const list = permsByRole.get(row.roleCode) ?? [];
      list.push(row.permissionCode);
      permsByRole.set(row.roleCode, list);
    }

    return users.map((u) => {
      const { passwordHash: _, ...rest } = u;
      return {
        ...rest,
        roleName: roleNameMap.get(u.role) ?? u.role,
        permissions: (permsByRole.get(u.role) ?? []).slice().sort(),
      };
    });
  }

  async findOne(id: string) {
    const user = await this.db.query.users.findFirst({
      where: eq(schema.users.id, id),
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const [[roleRecord], rolePerms] = await Promise.all([
      this.db
        .select()
        .from(schema.roles)
        .where(eq(schema.roles.code, user.role)),
      this.db
        .select({ permissionCode: schema.rolePermissions.permissionCode })
        .from(schema.rolePermissions)
        .where(eq(schema.rolePermissions.roleCode, user.role)),
    ]);

    const { passwordHash: _, ...result } = user;
    return {
      ...result,
      roleName: roleRecord?.name ?? user.role,
      permissions: rolePerms.map((p) => p.permissionCode).sort(),
    };
  }

  async update(id: string, updateUserDto: UpdateUserDto) {
    const user = await this.findOne(id);

    const updateData: Partial<typeof schema.users.$inferInsert> = {};
    if (updateUserDto.fullName) updateData.fullName = updateUserDto.fullName;
    if (updateUserDto.email) updateData.email = updateUserDto.email;
    if (updateUserDto.role) {
      const roleRecord = await this.assertValidRole(updateUserDto.role);
      updateData.role = roleRecord.code;
    }
    if (updateUserDto.department !== undefined)
      updateData.department = updateUserDto.department;
    if (updateUserDto.preferredLanguage)
      updateData.preferredLanguage =
        updateUserDto.preferredLanguage as (typeof schema.users.$inferInsert)['preferredLanguage'];
    if (updateUserDto.telegramChatId !== undefined)
      updateData.telegramChatId = updateUserDto.telegramChatId || null;

    if (Object.keys(updateData).length === 0) {
      return user;
    }

    await this.db
      .update(schema.users)
      .set(updateData)
      .where(eq(schema.users.id, id));

    return this.findOne(id);
  }

  async updateLanguage(id: string, language: string) {
    if (language !== 'en' && language !== 'am') {
      throw new BadRequestException('Invalid language');
    }
    const [updatedUser] = await this.db
      .update(schema.users)
      .set({ preferredLanguage: language })
      .where(eq(schema.users.id, id))
      .returning();
    const { passwordHash: _, ...result } = updatedUser;
    return result;
  }

  async deactivate(id: string) {
    await this.findOne(id);

    const [deactivatedUser] = await this.db
      .update(schema.users)
      .set({ isActive: false })
      .where(eq(schema.users.id, id))
      .returning();

    const { passwordHash: _, ...result } = deactivatedUser;
    return result;
  }

  async resetPassword(id: string, newPassword: string) {
    await this.findOne(id); // ensure exists

    const passwordHash = await bcrypt.hash(newPassword, 10);

    await this.db
      .update(schema.users)
      .set({ passwordHash })
      .where(eq(schema.users.id, id));

    // Revoke all refresh tokens for this user so they have to log in again
    await this.db
      .update(schema.refreshTokens)
      .set({ revokedAt: new Date().toISOString() })
      .where(eq(schema.refreshTokens.userId, id));

    return { message: 'Password reset successfully and sessions revoked' };
  }
}
