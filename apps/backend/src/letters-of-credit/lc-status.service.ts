import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DRIZZLE } from '@/db/db.token';
import { DrizzleDB } from '@/db/db.token';
import * as schema from '@/db/schema';
import { eq } from 'drizzle-orm';
import Decimal from 'decimal.js';

@Injectable()
export class LcStatusService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  // FR-03.2 ordered transition map
  private readonly ALLOWED_TRANSITIONS: Record<string, string[]> = {
    applied: ['opened'],
    opened: ['advised', 'amended'],
    advised: ['docs_submitted', 'amended'],
    amended: ['advised', 'docs_submitted'],
    docs_submitted: ['docs_received'],
    docs_received: ['docs_checked'],
    docs_checked: ['accepted', 'discrepancies_found'],
    discrepancies_found: ['accepted', 'docs_checked'], // docs_checked in case of re-check
    accepted: ['payment_authorised'],
    payment_authorised: ['settled'],
    settled: [],
  };

  async transition(
    lcId: string,
    newStatus: string,
    userId: string,
    remarks?: string,
  ) {
    return this.db.transaction(async (tx) => {
      const lc = await tx.query.lettersOfCredit.findFirst({
        where: eq(schema.lettersOfCredit.id, lcId),
      });

      if (!lc) {
        throw new NotFoundException(`LC ${lcId} not found`);
      }

      if (newStatus === 'amended') {
        throw new BadRequestException(
          'To amend an LC, submit an amendment with a mandatory amendment fee using the Amend LC action.',
        );
      }

      // Check ordered transition map
      const allowedNext = this.ALLOWED_TRANSITIONS[lc.status] || [];
      if (!allowedNext.includes(newStatus)) {
        throw new BadRequestException(
          `Invalid status transition from ${lc.status} to ${newStatus}. Allowed next states: ${allowedNext.join(', ')}`,
        );
      }

      // GM Approval Gate (SRS 2.3)
      if (newStatus === 'opened' && lc.status === 'applied') {
        const thresholdSetting = await tx.query.policySettings.findFirst({
          where: eq(schema.policySettings.key, 'lc_gm_threshold'),
        });

        if (thresholdSetting && thresholdSetting.valueNumeric) {
          const threshold = new Decimal(thresholdSetting.valueNumeric);
          const amountEtb = new Decimal(lc.amountEtb);

          if (amountEtb.greaterThan(threshold) && !lc.gmApprovedBy) {
            throw new BadRequestException(
              'GM Approval is required before opening this LC',
            );
          }
        }
      }

      // Enforce amendment + mandatory amendment fee when advancing from amended
      if (lc.status === 'amended') {
        if (tx.query?.lcAmendments?.findMany) {
          const amendments = await tx.query.lcAmendments.findMany({
            where: eq(schema.lcAmendments.lcId, lcId),
          });
          if (amendments.length === 0) {
            throw new BadRequestException(
              'An LC amendment record is required before advancing from amended status.',
            );
          }
        }
        if (tx.query?.lcBankCharges?.findMany) {
          const charges = await tx.query.lcBankCharges.findMany({
            where: eq(schema.lcBankCharges.lcId, lcId),
          });
          const hasAmendmentFee = charges.some(
            (c: any) =>
              c.chargeType === 'amendment_fee' && Number(c.amountEtb) > 0,
          );
          if (!hasAmendmentFee) {
            throw new BadRequestException(
              'An amendment fee bank charge must be recorded before advancing from amended status.',
            );
          }
        }
      }

      // Enforce uploaded & received required documents before advancing to docs_submitted or later stages
      const docGatedTargets = new Set([
        'docs_submitted',
        'docs_received',
        'docs_checked',
        'accepted',
        'discrepancies_found',
        'payment_authorised',
        'settled',
      ]);
      if (
        docGatedTargets.has(newStatus) &&
        tx.query?.lcRequiredDocuments?.findMany
      ) {
        const docs = await tx.query.lcRequiredDocuments.findMany({
          where: eq(schema.lcRequiredDocuments.lcId, lcId),
        });
        const requiredDocs = docs.filter((d: any) => d.isRequired !== false);
        const missingUploads = requiredDocs.filter((d: any) => !d.objectKey);
        if (missingUploads.length > 0) {
          throw new BadRequestException(
            'All required LC documents must be uploaded before advancing status.',
          );
        }
        const unreceivedDocs = requiredDocs.filter((d: any) => !d.isReceived);
        if (unreceivedDocs.length > 0) {
          throw new BadRequestException(
            'All required LC documents must be marked as received (switch ON) before advancing status.',
          );
        }
      }

      const updateValues: any = {
        status: newStatus as any,
        updatedBy: userId,
      };
      if (newStatus === 'discrepancies_found') {
        updateValues.discrepancyNotes = remarks?.trim() || null;
      }

      const [updated] = await tx
        .update(schema.lettersOfCredit)
        .set(updateValues)
        .where(eq(schema.lettersOfCredit.id, lcId))
        .returning();

      return updated;
    });
  }
}
