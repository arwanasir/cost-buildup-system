import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  NestInterceptor,
  UnauthorizedException,
} from '@nestjs/common';
import { from, lastValueFrom, Observable } from 'rxjs';
import { DRIZZLE } from '@/db/db.token';
import { isMultiTenant } from './tenant-context';
import { runInTenant } from './tenant-db';

/**
 * With MULTI_TENANT=true, runs each authenticated request inside a database
 * transaction scoped to the tenant in the access token. Off by default.
 * Requests without a user (login, health) are not scoped.
 */
@Injectable()
export class TenantInterceptor implements NestInterceptor {
  constructor(@Inject(DRIZZLE) private readonly db: any) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    if (!isMultiTenant() || context.getType() !== 'http') {
      return next.handle();
    }
    const user = context.switchToHttp().getRequest().user;
    // Platform operators (the company's own staff) are outside any tenant.
    if (!user || user.isPlatform) return next.handle();
    if (!user.tenantId) {
      throw new UnauthorizedException('Token has no tenant.');
    }
    return from(
      runInTenant(this.db, user.tenantId, () => lastValueFrom(next.handle())),
    );
  }
}
