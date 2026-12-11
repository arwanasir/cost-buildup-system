import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
import * as bcrypt from 'bcrypt';
import { DRIZZLE, DrizzleDB } from '@/db/db.token';
import * as schema from '@/db/schema/schema';

const MAX_FAILED = 5;
const LOCK_MS = 15 * 60 * 1000;

/** Sign-in for the company's own staff (platform operators), outside any tenant. */
@Injectable()
export class PlatformAuthService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async login(email: string, password: string) {
    const [op] = await this.db
      .select()
      .from(schema.platformOperators)
      .where(eq(schema.platformOperators.email, email));
    if (!op || !op.isActive) {
      throw new UnauthorizedException('Invalid Credentials');
    }
    const now = new Date();
    if (op.lockedUntil && new Date(op.lockedUntil) > now) {
      throw new HttpException(
        {
          statusCode: HttpStatus.LOCKED,
          error: 'Locked',
          message: 'Account is temporarily locked. Try again later.',
        },
        HttpStatus.LOCKED,
      );
    }
    if (!(await bcrypt.compare(password, op.passwordHash))) {
      const count = op.failedLoginCount + 1;
      await this.db
        .update(schema.platformOperators)
        .set({
          failedLoginCount: count >= MAX_FAILED ? 0 : count,
          lockedUntil:
            count >= MAX_FAILED
              ? new Date(now.getTime() + LOCK_MS).toISOString()
              : null,
          updatedAt: now.toISOString(),
        })
        .where(eq(schema.platformOperators.id, op.id));
      throw new UnauthorizedException('Invalid Credentials');
    }
    if (op.failedLoginCount > 0 || op.lockedUntil) {
      await this.db
        .update(schema.platformOperators)
        .set({ failedLoginCount: 0, lockedUntil: null })
        .where(eq(schema.platformOperators.id, op.id));
    }
    const accessToken = this.jwt.sign(
      { sub: op.id, email: op.email, typ: 'platform' },
      {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        expiresIn: '15m' as any,
      },
    );
    return {
      accessToken,
      operator: { id: op.id, email: op.email, fullName: op.fullName },
    };
  }
}
