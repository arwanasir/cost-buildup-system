import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { DRIZZLE, DrizzleDB } from '@/db/db.token';
import * as schema from '@/db/schema/schema';
import { PlanLimitsService } from '@/plans/plan-limits.service';
import { StorageService } from '@/storage/storage.service';
import { currentTenantId, isMultiTenant } from '@/tenancy/tenant-context';

export const LOGO_MAX_BYTES = 512 * 1024;
export const LOGO_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
};

export interface BrandingView {
  productName: string;
  name: string | null;
  logoUrl: string | null;
  primaryColor: string | null;
  /** What this plan lets the company change: none = name only. */
  level: 'none' | 'logo' | 'full';
}

/**
 * A company's own name, logo and colour. The company name is open to every
 * plan; the logo needs the "logo" level and the colour the "full" level.
 */
@Injectable()
export class BrandingService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly config: ConfigService,
    private readonly plans: PlanLimitsService,
    private readonly storage: StorageService,
  ) {}

  private tenant(): string {
    const id = currentTenantId();
    if (!id) throw new UnauthorizedException();
    return id;
  }

  productName(): string {
    return this.config.get<string>('PRODUCT_NAME') || 'Cost Buildup';
  }

  private async level(): Promise<'none' | 'logo' | 'full'> {
    if (!isMultiTenant()) return 'full';
    const e = await this.plans.getEntitlements(this.tenant());
    const v = e.features['branding'];
    return v === 'full' ? 'full' : v === 'logo' ? 'logo' : 'none';
  }

  private async row(id: string) {
    const [t] = await this.db
      .select()
      .from(schema.tenants)
      .where(eq(schema.tenants.id, id));
    return t;
  }

  async get(): Promise<BrandingView> {
    const productName = this.productName();
    if (!isMultiTenant()) {
      return {
        productName,
        name: null,
        logoUrl: null,
        primaryColor: null,
        level: 'full',
      };
    }
    const id = this.tenant();
    const t = await this.row(id);
    const level = await this.level();
    // What the plan no longer allows is simply not shown (e.g. after a downgrade).
    const logoUrl =
      t?.logoKey && level !== 'none'
        ? await this.storage.getSignedUrl(t.logoKey)
        : null;
    return {
      productName,
      name: t?.displayName || t?.name || null,
      logoUrl,
      primaryColor: level === 'full' ? (t?.primaryColor ?? null) : null,
      level,
    };
  }

  /** The name that goes into emails for a company. */
  async companyName(tenantId: string): Promise<string> {
    const t = await this.row(tenantId);
    return t?.displayName || t?.name || this.productName();
  }

  async update(input: {
    name?: string | null;
    primaryColor?: string | null;
  }): Promise<BrandingView> {
    if (!isMultiTenant()) {
      throw new BadRequestException(
        'Company branding is only available with multiple companies.',
      );
    }
    const id = this.tenant();
    const patch: Partial<typeof schema.tenants.$inferInsert> = {
      updatedAt: new Date().toISOString(),
    };
    if (input.name !== undefined)
      patch.displayName = input.name?.trim() || null;
    if (input.primaryColor !== undefined) {
      if (input.primaryColor !== null) {
        if ((await this.level()) !== 'full') {
          throw new ForbiddenException({
            code: 'PLAN_FEATURE',
            message:
              'A custom colour is not included in your plan. Upgrade to use it.',
          });
        }
      }
      patch.primaryColor = input.primaryColor;
    }
    await this.db
      .update(schema.tenants)
      .set(patch)
      .where(eq(schema.tenants.id, id));
    return this.get();
  }

  async setLogo(file: { buffer: Buffer; mimetype: string; size?: number }) {
    if (!isMultiTenant()) {
      throw new BadRequestException(
        'Company branding is only available with multiple companies.',
      );
    }
    const ext = LOGO_TYPES[file.mimetype];
    if (!ext) throw new BadRequestException('The logo must be PNG or JPG.');
    if ((file.size ?? file.buffer.length) > LOGO_MAX_BYTES) {
      throw new BadRequestException('The logo must be smaller than 512 KB.');
    }
    await this.plans.requireFeature('branding', 'A custom logo');
    const id = this.tenant();
    const key = `branding/logo-${uuidv4()}.${ext}`;
    await this.storage.upload(file.buffer, key, file.mimetype);
    const old = (await this.row(id))?.logoKey;
    await this.db
      .update(schema.tenants)
      .set({ logoKey: key, updatedAt: new Date().toISOString() })
      .where(eq(schema.tenants.id, id));
    if (old) await this.storage.delete(old).catch(() => undefined);
    return this.get();
  }

  async removeLogo() {
    if (!isMultiTenant()) return this.get();
    const id = this.tenant();
    const old = (await this.row(id))?.logoKey;
    await this.db
      .update(schema.tenants)
      .set({ logoKey: null, updatedAt: new Date().toISOString() })
      .where(eq(schema.tenants.id, id));
    if (old) await this.storage.delete(old).catch(() => undefined);
    return this.get();
  }
}
