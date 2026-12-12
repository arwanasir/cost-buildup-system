import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { and, eq, isNotNull } from 'drizzle-orm';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DRIZZLE } from '@/db/db.token';
import * as schema from '@/db/schema/schema';
import { seedTenantDefaults } from '@/db/seed/tenant-defaults';
import { EmailChannel } from '@/notifications/channels/email.channel';
import { PlanLimitsService } from '@/plans/plan-limits.service';
import { rootDb, runInTenant } from '@/tenancy/tenant-db';
import { normalizeSlug, slugProblem } from './workspace-slug';

/** How long the activation link in the welcome email stays valid. */
export const ACTIVATION_DAYS = 7;

export interface ProvisionInput {
  companyName: string;
  slug: string;
  adminEmail: string;
  adminName: string;
  planCode: string;
  months: number;
  orderRef?: string;
}

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

function dbError(e: any): { code?: string; constraint?: string } {
  const src = e?.cause ?? e;
  return { code: src?.code, constraint: src?.constraint };
}

/**
 * Creates and manages customer workspaces for the website: after a payment is
 * confirmed the website calls this to create the company, its first
 * administrator and its starting data, and to renew, change or suspend it.
 */
@Injectable()
export class ProvisioningService {
  private readonly logger = new Logger(ProvisioningService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: any,
    private readonly plans: PlanLimitsService,
    private readonly email: EmailChannel,
    private readonly config: ConfigService,
  ) {}

  async checkSlug(raw: string) {
    const slug = normalizeSlug(raw);
    const problem = slugProblem(slug);
    if (problem) return { slug, available: false, reason: problem };
    const [taken] = await this.db
      .select({ id: schema.tenants.id })
      .from(schema.tenants)
      .where(eq(schema.tenants.slug, slug));
    return taken
      ? { slug, available: false, reason: 'This address is already taken.' }
      : { slug, available: true, reason: null };
  }

  async provision(input: ProvisionInput) {
    const slug = normalizeSlug(input.slug);
    const problem = slugProblem(slug);
    if (problem) throw new BadRequestException(problem);

    // The website retries failed calls: the same order returns the same workspace.
    if (input.orderRef) {
      const existing = await this.findByOrderRef(input.orderRef);
      if (existing)
        return { ...(await this.describe(existing)), alreadyProvisioned: true };
    }

    const [plan] = await this.db
      .select()
      .from(schema.plans)
      .where(eq(schema.plans.code, input.planCode));
    if (!plan) throw new BadRequestException('Unknown plan.');

    const tenantId = randomUUID();
    const token = randomBytes(32).toString('hex');
    const adminEmail = input.adminEmail.trim().toLowerCase();
    const paidUntil = new Date();
    paidUntil.setUTCMonth(paidUntil.getUTCMonth() + input.months);

    try {
      // One transaction: either the whole workspace exists, or nothing does.
      await runInTenant(rootDb(this.db), tenantId, async () => {
        await this.db
          .insert(schema.tenants)
          .values({ id: tenantId, name: input.companyName.trim(), slug });
        await this.db.insert(schema.subscriptions).values({
          tenantId,
          planCode: plan.code,
          paidUntil: paidUntil.toISOString(),
          externalRef: input.orderRef ?? null,
        });
        await seedTenantDefaults(this.db);
        await this.db.insert(schema.users).values({
          email: adminEmail,
          fullName: input.adminName.trim(),
          role: 'system_admin',
          // Nobody knows this password: the owner sets their own via the link.
          passwordHash: await bcrypt.hash(randomBytes(32).toString('hex'), 10),
          isActive: true,
          resetTokenHash: sha256(token),
          resetTokenExpires: this.activationExpiry(),
        });
      });
    } catch (e: any) {
      const { code, constraint } = dbError(e);
      if (code === '23505') {
        if (constraint === 'uq_subscriptions_external_ref' && input.orderRef) {
          const existing = await this.findByOrderRef(input.orderRef);
          if (existing)
            return {
              ...(await this.describe(existing)),
              alreadyProvisioned: true,
            };
        }
        if (constraint === 'tenants_slug_unique') {
          throw new ConflictException(
            'This workspace address is already taken.',
          );
        }
        throw new ConflictException(
          'This email address already has a workspace.',
        );
      }
      throw e;
    }

    const emailSent = await this.sendActivation(
      adminEmail,
      input.adminName,
      input.companyName,
      token,
    );
    return {
      ...(await this.describe(tenantId)),
      alreadyProvisioned: false,
      emailSent,
      ...(process.env.NODE_ENV === 'production'
        ? {}
        : { _devActivationToken: token }),
    };
  }

  /** Sends a fresh activation link to a workspace whose owner has not set a password yet. */
  async resendActivation(slug: string) {
    const tenant = await this.bySlug(slug);
    const token = randomBytes(32).toString('hex');
    const owner = await runInTenant(rootDb(this.db), tenant.id, async () => {
      const [admin] = await this.db
        .select()
        .from(schema.users)
        .where(
          and(
            eq(schema.users.role, 'system_admin'),
            isNotNull(schema.users.resetTokenHash),
          ),
        )
        .orderBy(schema.users.createdAt)
        .limit(1);
      if (!admin) return null;
      await this.db
        .update(schema.users)
        .set({
          resetTokenHash: sha256(token),
          resetTokenExpires: this.activationExpiry(),
        })
        .where(eq(schema.users.id, admin.id));
      return admin;
    });
    if (!owner) {
      throw new ConflictException(
        'The owner has already activated this workspace.',
      );
    }
    const emailSent = await this.sendActivation(
      owner.email,
      owner.fullName,
      tenant.name,
      token,
    );
    return {
      emailSent,
      ...(process.env.NODE_ENV === 'production'
        ? {}
        : { _devActivationToken: token }),
    };
  }

  async get(slug: string) {
    return this.describe((await this.bySlug(slug)).id);
  }

  async renew(slug: string, months: number) {
    const t = await this.bySlug(slug);
    await this.plans.renew(t.id, months);
    return this.describe(t.id);
  }

  async changePlan(slug: string, planCode: string) {
    const t = await this.bySlug(slug);
    const [plan] = await this.db
      .select({ code: schema.plans.code })
      .from(schema.plans)
      .where(eq(schema.plans.code, planCode));
    if (!plan) throw new BadRequestException('Unknown plan.');
    await this.db
      .update(schema.subscriptions)
      .set({ planCode, updatedAt: new Date().toISOString() })
      .where(eq(schema.subscriptions.tenantId, t.id));
    return this.describe(t.id);
  }

  async addShipmentPack(slug: string, shipments: number) {
    const t = await this.bySlug(slug);
    await this.plans.addShipmentPack(t.id, shipments);
    return this.describe(t.id);
  }

  async setStatus(slug: string, status: 'active' | 'suspended') {
    const t = await this.bySlug(slug);
    await this.db
      .update(schema.tenants)
      .set({ status, updatedAt: new Date().toISOString() })
      .where(eq(schema.tenants.id, t.id));
    return this.describe(t.id);
  }

  private activationExpiry(): Date {
    return new Date(Date.now() + ACTIVATION_DAYS * 86_400_000);
  }

  private async bySlug(raw: string) {
    const [t] = await this.db
      .select()
      .from(schema.tenants)
      .where(eq(schema.tenants.slug, normalizeSlug(raw)));
    if (!t) throw new NotFoundException('Workspace not found.');
    return t;
  }

  private async findByOrderRef(ref: string): Promise<string | null> {
    const [s] = await this.db
      .select({ tenantId: schema.subscriptions.tenantId })
      .from(schema.subscriptions)
      .where(eq(schema.subscriptions.externalRef, ref));
    return s?.tenantId ?? null;
  }

  private async describe(tenantId: string) {
    const [t] = await this.db
      .select()
      .from(schema.tenants)
      .where(eq(schema.tenants.id, tenantId));
    const s = await this.plans.summary(tenantId);
    return {
      tenantId,
      slug: t.slug,
      name: t.name,
      status: t.status,
      plan: s.planCode,
      paidUntil: s.paidUntil,
      shipmentsLimit: s.shipmentsLimit,
      shipmentsUsed: s.shipmentsUsed,
      storageLimitBytes: s.storageLimitBytes,
      storageUsedBytes: s.storageUsedBytes,
    };
  }

  private async sendActivation(
    to: string,
    name: string,
    company: string,
    token: string,
  ): Promise<boolean> {
    const base = (this.config.get<string>('FRONTEND_URL') ?? '').replace(
      /\/$/,
      '',
    );
    const link = `${base}/activate?token=${token}`;
    const sent = await this.email.sendTo(
      to,
      `Activate your ${company} workspace`,
      `Hello ${name},\n\nYour workspace for ${company} is ready.\n\n` +
        `Open this link to choose your password and start using it. ` +
        `The link works for ${ACTIVATION_DAYS} days:\n\n${link}\n\n` +
        `If you did not order this, you can ignore this email.`,
    );
    if (!sent) {
      this.logger.warn(`Activation email to ${to} was not sent.`);
    }
    return sent;
  }
}
