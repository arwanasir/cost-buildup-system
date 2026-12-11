import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
import { DRIZZLE, DrizzleDB } from '@/db/db.token';
import * as schema from '@/db/schema/schema';

@Injectable()
export class PlatformJwtStrategy extends PassportStrategy(
  Strategy,
  'platform-jwt',
) {
  constructor(
    configService: ConfigService,
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  async validate(payload: { sub?: string; typ?: string }) {
    // Only platform tokens; a tenant user's token is never accepted here.
    if (payload.typ !== 'platform' || !payload.sub) {
      throw new UnauthorizedException('Invalid token');
    }
    const [op] = await this.db
      .select({
        id: schema.platformOperators.id,
        isActive: schema.platformOperators.isActive,
      })
      .from(schema.platformOperators)
      .where(eq(schema.platformOperators.id, payload.sub));
    if (!op || !op.isActive) throw new UnauthorizedException('Not active');
    return { id: op.id, operatorId: op.id, isPlatform: true };
  }
}
