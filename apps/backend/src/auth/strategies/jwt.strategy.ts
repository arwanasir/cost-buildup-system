import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
import { DRIZZLE, DrizzleDB } from '@/db/db.token';
import * as schema from '@/db/schema/schema';

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
}

// Endpoints a user with a temporary password may still call.
const ALLOWED_WHILE_PASSWORD_CHANGE_PENDING = [
  '/auth/change-password',
  '/auth/me',
  '/auth/logout',
];

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      passReqToCallback: true,
    });
  }

  async validate(
    req: { originalUrl?: string; url?: string },
    payload: JwtPayload,
  ) {
    if (!payload.sub) {
      throw new UnauthorizedException('Invalid token payload');
    }

    // A user who still has a temporary password may only change it. Enforced
    // here (not just in the UI) so the API cannot be used to skip the change.
    const [account] = await this.db
      .select({
        mustChangePassword: schema.users.mustChangePassword,
        isActive: schema.users.isActive,
      })
      .from(schema.users)
      .where(eq(schema.users.id, payload.sub));
    if (!account || !account.isActive) {
      throw new UnauthorizedException('Account is not active');
    }
    if (account.mustChangePassword) {
      const path = (req.originalUrl ?? req.url ?? '').split('?')[0];
      const allowed = ALLOWED_WHILE_PASSWORD_CHANGE_PENDING.some((p) =>
        path.endsWith(p),
      );
      if (!allowed) {
        throw new ForbiddenException(
          'You must change your temporary password before continuing.',
        );
      }
    }

    return {
      id: payload.sub,
      sub: payload.sub,
      userId: payload.sub,
      email: payload.email,
      role: payload.role,
    };
  }
}
