import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DRIZZLE } from '@/db/db.token';
import { DrizzleDB } from '@/db/db.token';
import { CreateLcDto } from './dto/create-lc.dto';
import { AmendLcDto } from './dto/amend-lc.dto';
import { LcChargeType } from './dto/add-bank-charge.dto';
import * as schema from '@/db/schema';
import { inArray, eq, and, lte } from 'drizzle-orm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import Decimal from 'decimal.js';
import { StorageService } from '@/storage/storage.service';
import { PlanLimitsService } from '@/plans/plan-limits.service';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class LettersOfCreditService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly eventEmitter: EventEmitter2,
    @Optional() private readonly storageService?: StorageService,
    @Optional() private readonly plans?: PlanLimitsService,
  ) {}

  async create(createLcDto: CreateLcDto, userId: string) {
    return this.db.transaction(async (tx) => {
      // 1. Fetch all POs
      const pos = await tx.query.importPurchaseOrders.findMany({
        where: inArray(schema.importPurchaseOrders.id, createLcDto.poIds),
      });

      if (pos.length !== createLcDto.poIds.length) {
        throw new BadRequestException('One or more POs not found');
      }

      // 2. Validate all POs belong to same supplier, are approved, and BR08: lcId is null
      const supplierId = pos[0].supplierId;
      for (const po of pos) {
        if (po.supplierId !== supplierId) {
          throw new BadRequestException(
            'All POs must belong to the same supplier',
          );
        }
        if (po.lcId) {
          throw new BadRequestException(
            `Purchase Order ${po.id} already has an LC attached (BR08)`,
          );
        }
        if (po.status !== 'approved') {
          throw new BadRequestException(
            `Purchase Order ${po.id} is not in approved status`,
          );
        }
      }

      // 3. Create LC Header
      const [lc] = await tx
        .insert(schema.lettersOfCredit)
        .values({
          lcNumber: createLcDto.lcNumber,
          supplierId,
          issuingBank: createLcDto.issuingBank,
          advisingBank: createLcDto.advisingBank,
          lcType: createLcDto.lcType as any,
          amountForeign: createLcDto.amountForeign.toString(),
          currency: createLcDto.currency,
          fxRate: createLcDto.fxRate.toString(),
          amountEtb: new Decimal(createLcDto.amountForeign)
            .times(createLcDto.fxRate)
            .toDecimalPlaces(4)
            .toString(),
          openingDate: createLcDto.openingDate,
          expiryDate: createLcDto.expiryDate,
          lastShipmentDate: createLcDto.lastShipmentDate,
          presentationPeriodDays: createLcDto.presentationPeriodDays,
          incoterm: createLcDto.incoterm,
          partialShipmentAllowed: createLcDto.partialShipmentAllowed,
          transhipmentAllowed: createLcDto.transhipmentAllowed,
          specialConditions: createLcDto.specialConditions,
          status: 'applied',
          createdBy: userId,
          updatedBy: userId,
        })
        .returning();

      // 4. Attach Documents
      if (
        createLcDto.requiredDocuments &&
        createLcDto.requiredDocuments.length > 0
      ) {
        const docs = createLcDto.requiredDocuments.map((doc) => ({
          lcId: lc.id,
          documentType: doc.documentType as any,
          isRequired: doc.isRequired ?? true,
          notes: doc.notes,
        }));
        await tx.insert(schema.lcRequiredDocuments).values(docs);
      }

      // 5. Link the POs to the LC and advance their lifecycle status.
      await tx
        .update(schema.importPurchaseOrders)
        .set({
          lcId: lc.id,
          status: 'lc_applied',
          updatedBy: userId,
        })
        .where(inArray(schema.importPurchaseOrders.id, createLcDto.poIds));

      return lc;
    });
  }

  async gmApprove(lcId: string, userId: string) {
    return this.db.transaction(async (tx) => {
      const lc = await tx.query.lettersOfCredit.findFirst({
        where: eq(schema.lettersOfCredit.id, lcId),
      });
      if (!lc) throw new NotFoundException(`LC ${lcId} not found`);
      if (lc.status !== 'applied')
        throw new BadRequestException(
          `LC is in ${lc.status} status and cannot be GM approved`,
        );
      if (lc.gmApprovedBy)
        throw new BadRequestException(`LC is already GM approved`);

      const [updated] = await tx
        .update(schema.lettersOfCredit)
        .set({ gmApprovedBy: userId, updatedBy: userId })
        .where(eq(schema.lettersOfCredit.id, lcId))
        .returning();

      return updated;
    });
  }
  async amend(lcId: string, amendLcDto: AmendLcDto, userId: string) {
    let recordedCharge:
      | {
          lcId: string;
          chargeId: string;
          chargeType: string;
          amountEtb: string;
          issuingBank: string;
          createdBy: string;
        }
      | undefined;

    const result = await this.db.transaction(async (tx) => {
      const lc = await tx.query.lettersOfCredit.findFirst({
        where: eq(schema.lettersOfCredit.id, lcId),
      });

      if (!lc) {
        throw new NotFoundException(`LC ${lcId} not found`);
      }

      if (!['opened', 'advised'].includes(lc.status)) {
        throw new BadRequestException(
          lc.status === 'amended'
            ? 'This LC has already been amended and cannot be amended again.'
            : `Cannot amend LC in ${lc.status} status`,
        );
      }

      const existingAmendments = await tx.query.lcAmendments.findMany({
        where: eq(schema.lcAmendments.lcId, lcId),
      });
      if (existingAmendments.length > 0) {
        throw new BadRequestException(
          'This LC has already been amended and cannot be amended again.',
        );
      }

      if (tx.query?.lcBankCharges?.findMany) {
        const existingCharges = await tx.query.lcBankCharges.findMany({
          where: eq(schema.lcBankCharges.lcId, lcId),
        });
        const hasExistingAmendmentFee = existingCharges.some(
          (c: any) =>
            c.chargeType === 'amendment_fee' && Number(c.amountEtb) > 0,
        );
        if (hasExistingAmendmentFee) {
          throw new BadRequestException(
            'An amendment fee has already been recorded for this LC.',
          );
        }
      }

      if (
        amendLcDto.amendmentFeeEtb === undefined ||
        amendLcDto.amendmentFeeEtb === null ||
        Number(amendLcDto.amendmentFeeEtb) <= 0
      ) {
        throw new BadRequestException(
          'Amendment fee (ETB) is strictly required when amending an LC.',
        );
      }

      const amendmentNo = existingAmendments.length + 1;

      if (amendLcDto.newExpiryDate && amendLcDto.newLastShipmentDate) {
        if (
          new Date(amendLcDto.newLastShipmentDate) >
          new Date(amendLcDto.newExpiryDate)
        ) {
          throw new BadRequestException(
            'newLastShipmentDate must be before newExpiryDate',
          );
        }
      }

      const [amendment] = await tx
        .insert(schema.lcAmendments)
        .values({
          lcId,
          amendmentNo,
          amountDelta: amendLcDto.amountDelta
            ? amendLcDto.amountDelta.toString()
            : '0.0000',
          newExpiryDate: amendLcDto.newExpiryDate,
          newLastShipmentDate: amendLcDto.newLastShipmentDate,
          description: amendLcDto.description,
        })
        .returning();

      if (amendLcDto.amendmentFeeEtb) {
        const [charge] = await tx
          .insert(schema.lcBankCharges)
          .values({
            lcId,
            chargeType: 'amendment_fee',
            amountEtb: amendLcDto.amendmentFeeEtb.toString(),
            chargeDate: new Date().toISOString().split('T')[0],
            createdBy: userId,
            updatedBy: userId,
          })
          .returning();

        recordedCharge = {
          lcId,
          chargeId: charge.id,
          chargeType: charge.chargeType,
          amountEtb: charge.amountEtb,
          issuingBank: lc.issuingBank,
          createdBy: userId,
        };
      }

      const updatePayload: any = {
        status: 'amended',
        updatedBy: userId,
      };

      if (amendLcDto.newExpiryDate) {
        updatePayload.expiryDate = amendLcDto.newExpiryDate;
      }
      if (amendLcDto.newLastShipmentDate) {
        updatePayload.lastShipmentDate = amendLcDto.newLastShipmentDate;
      }
      if (amendLcDto.amountDelta) {
        const currentForeign = new Decimal(lc.amountForeign);
        const newForeign = currentForeign.plus(amendLcDto.amountDelta);
        const currentFx = new Decimal(lc.fxRate);

        updatePayload.amountForeign = newForeign.toDecimalPlaces(4).toString();
        updatePayload.amountEtb = newForeign
          .times(currentFx)
          .toDecimalPlaces(4)
          .toString();
      }

      const [updated] = await tx
        .update(schema.lettersOfCredit)
        .set(updatePayload)
        .where(eq(schema.lettersOfCredit.id, lcId))
        .returning();

      return { lc: updated, amendment };
    });

    if (recordedCharge) {
      await this.eventEmitter.emitAsync('lc.charge.recorded', recordedCharge);
    }

    return result;
  }
  async findAll(query: {
    status?: string;
    supplierId?: string;
    expiringWithinDays?: number;
  }) {
    const conditions: any[] = [];

    if (query.status) {
      conditions.push(eq(schema.lettersOfCredit.status, query.status as any));
    }
    if (query.supplierId) {
      conditions.push(eq(schema.lettersOfCredit.supplierId, query.supplierId));
    }
    if (query.expiringWithinDays) {
      const targetDate = new Date();
      targetDate.setDate(
        targetDate.getDate() + Number(query.expiringWithinDays),
      );
      conditions.push(
        lte(
          schema.lettersOfCredit.expiryDate,
          targetDate.toISOString().split('T')[0],
        ),
      );
    }

    return this.db.query.lettersOfCredit.findMany({
      where: conditions.length > 0 ? (and as any)(...conditions) : undefined,
      with: {
        supplier: {
          columns: { id: true, name: true, country: true },
        },
        pos: {
          columns: { id: true, poNumber: true },
        },
      },
    });
  }

  async findOne(lcId: string) {
    const lc = await this.db.query.lettersOfCredit.findFirst({
      where: eq(schema.lettersOfCredit.id, lcId),
      with: {
        supplier: {
          columns: { id: true, name: true, country: true, defaultCurrency: true },
        },
        pos: {
          columns: { id: true, poNumber: true, currency: true },
        },
      },
    });
    if (!lc) throw new NotFoundException(`LC ${lcId} not found`);

    const rawDocuments = await this.db.query.lcRequiredDocuments.findMany({
      where: eq(schema.lcRequiredDocuments.lcId, lcId),
    });
    const documents = await Promise.all(
      rawDocuments.map(async (doc) => {
        if (doc.objectKey && this.storageService) {
          try {
            const url = await this.storageService.getSignedUrl(
              doc.objectKey,
              900,
            );
            return { ...doc, url };
          } catch {
            return doc;
          }
        }
        return doc;
      }),
    );
    const charges = await this.db.query.lcBankCharges.findMany({
      where: eq(schema.lcBankCharges.lcId, lcId),
    });
    const amendments = await this.db.query.lcAmendments.findMany({
      where: eq(schema.lcAmendments.lcId, lcId),
    });

    return { ...lc, documents, charges, amendments };
  }

  async update(lcId: string, updateLcDto: any, userId: string) {
    const lc = await this.db.query.lettersOfCredit.findFirst({
      where: eq(schema.lettersOfCredit.id, lcId),
    });
    if (!lc) throw new NotFoundException(`LC ${lcId} not found`);

    const [updated] = await this.db
      .update(schema.lettersOfCredit)
      .set({ ...updateLcDto, updatedBy: userId })
      .where(eq(schema.lettersOfCredit.id, lcId))
      .returning();

    return updated;
  }

  async getCharges(lcId: string) {
    return this.db.query.lcBankCharges.findMany({
      where: eq(schema.lcBankCharges.lcId, lcId),
    });
  }

  async addCharge(
    lcId: string,
    dto: import('./dto/add-bank-charge.dto').AddBankChargeDto,
    userId: string,
  ) {
    if (dto.chargeType === LcChargeType.AMENDMENT_FEE) {
      throw new BadRequestException(
        'Amendment fees must be recorded using the Amend LC action.',
      );
    }

    const result = await this.db.transaction(async (tx) => {
      const lc = await tx.query.lettersOfCredit.findFirst({
        where: eq(schema.lettersOfCredit.id, lcId),
      });
      if (!lc) throw new NotFoundException('LC not found');

      if (tx.query?.lcBankCharges?.findMany) {
        const existingCharges = await tx.query.lcBankCharges.findMany({
          where: eq(schema.lcBankCharges.lcId, lcId),
        });
        if (
          existingCharges.some((c: any) => c.chargeType === dto.chargeType)
        ) {
          throw new BadRequestException(
            `A ${dto.chargeType.replace(/_/g, ' ')} charge has already been recorded for this LC. Please edit the existing charge instead.`,
          );
        }
      }

      const [charge] = await tx
        .insert(schema.lcBankCharges)
        .values({
          lcId,
          chargeType: dto.chargeType,
          amountEtb: dto.amountEtb.toString(),
          chargeDate: dto.chargeDate,
          bankReference: dto.bankReference,
          createdBy: userId,
          updatedBy: userId,
        })
        .returning();
      return {
        charge,
        event: {
          lcId,
          chargeId: charge.id,
          chargeType: charge.chargeType,
          amountEtb: charge.amountEtb,
          issuingBank: lc.issuingBank,
          createdBy: userId,
        },
      };
    });

    await this.eventEmitter.emitAsync('lc.charge.recorded', result.event);
    return result.charge;
  }

  async updateCharge(
    lcId: string,
    chargeId: string,
    dto: import('./dto/add-bank-charge.dto').AddBankChargeDto,
    userId: string,
  ) {
    const shipmentIds = await this.db.transaction(async (tx) => {
      const charge = await tx.query.lcBankCharges.findFirst({
        where: and(
          eq(schema.lcBankCharges.id, chargeId),
          eq(schema.lcBankCharges.lcId, lcId),
        ),
      });
      if (!charge) throw new NotFoundException('LC bank charge not found');

      if (
        dto.chargeType === LcChargeType.AMENDMENT_FEE &&
        charge.chargeType !== LcChargeType.AMENDMENT_FEE
      ) {
        throw new BadRequestException(
          'Amendment fees must be recorded using the Amend LC action.',
        );
      }

      if (
        dto.chargeType !== charge.chargeType &&
        tx.query?.lcBankCharges?.findMany
      ) {
        const existingCharges = await tx.query.lcBankCharges.findMany({
          where: eq(schema.lcBankCharges.lcId, lcId),
        });
        if (
          existingCharges.some(
            (c: any) => c.id !== chargeId && c.chargeType === dto.chargeType,
          )
        ) {
          throw new BadRequestException(
            `A ${dto.chargeType.replace(/_/g, ' ')} charge has already been recorded for this LC.`,
          );
        }
      }

      const shipments = await tx.query.importShipments.findMany({
        where: eq(schema.importShipments.lcId, lcId),
      });
      if (shipments.some((shipment) => shipment.isFinalised)) {
        throw new BadRequestException(
          'This charge cannot be edited because a linked shipment has been finalised.',
        );
      }

      const linkedEntries = await tx.query.importCostEntries.findMany({
        where: and(
          eq(schema.importCostEntries.source, 'lc_bank_charge'),
          eq(schema.importCostEntries.sourceRefId, chargeId),
        ),
      });

      await tx
        .update(schema.lcBankCharges)
        .set({
          chargeType: dto.chargeType,
          amountEtb: dto.amountEtb.toString(),
          chargeDate: dto.chargeDate,
          bankReference: dto.bankReference,
          updatedBy: userId,
        })
        .where(
          and(
            eq(schema.lcBankCharges.id, chargeId),
            eq(schema.lcBankCharges.lcId, lcId),
          ),
        );

      if (linkedEntries.length > 0) {
        const splitAmount = new Decimal(dto.amountEtb)
          .div(linkedEntries.length)
          .toDecimalPlaces(4)
          .toString();
        for (const entry of linkedEntries) {
          await tx
            .update(schema.importCostEntries)
            .set({ amountEtb: splitAmount, costSubcategory: dto.chargeType })
            .where(eq(schema.importCostEntries.id, entry.id));
        }
      }

      return [...new Set(linkedEntries.map((entry) => entry.shipmentId))];
    });

    shipmentIds.forEach((shipmentId) =>
      this.eventEmitter.emit('cost.changed', { shipmentId }),
    );
    return this.db.query.lcBankCharges.findFirst({
      where: and(
        eq(schema.lcBankCharges.id, chargeId),
        eq(schema.lcBankCharges.lcId, lcId),
      ),
    });
  }

  async uploadDocument(
    lcId: string,
    docId: string,
    file: Express.Multer.File,
    userId: string,
  ) {
    if (!this.storageService) {
      throw new BadRequestException('Document storage service is unavailable.');
    }

    const existingDoc = await this.db.query.lcRequiredDocuments.findFirst({
      where: (and as any)(
        eq(schema.lcRequiredDocuments.id, docId),
        eq(schema.lcRequiredDocuments.lcId, lcId),
      ),
    });

    if (!existingDoc) {
      throw new NotFoundException(`Document ${docId} not found on LC ${lcId}`);
    }

    await this.plans?.assertCanStore(file.size ?? file.buffer.length);

    const cleanFileName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
    const objectKey = `letters-of-credit/${lcId}/${existingDoc.documentType}/${uuidv4()}-${cleanFileName}`;

    await this.storageService.upload(file.buffer, objectKey, file.mimetype);

    const [updated] = await this.db
      .update(schema.lcRequiredDocuments)
      .set({
        objectKey,
        fileName: file.originalname,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        uploadedAt: new Date().toISOString(),
        uploadedBy: userId,
        isReceived: true,
      })
      .where(
        (and as any)(
          eq(schema.lcRequiredDocuments.id, docId),
          eq(schema.lcRequiredDocuments.lcId, lcId),
        ),
      )
      .returning();

    let url: string | undefined;
    try {
      url = await this.storageService.getSignedUrl(objectKey, 900);
    } catch {
      url = undefined;
    }

    return { ...updated, url };
  }

  async markDocumentReceived(lcId: string, docId: string, isReceived: boolean) {
    const existingDoc = await this.db.query.lcRequiredDocuments.findFirst({
      where: (and as any)(
        eq(schema.lcRequiredDocuments.id, docId),
        eq(schema.lcRequiredDocuments.lcId, lcId),
      ),
    });

    if (!existingDoc) {
      throw new NotFoundException(`Document ${docId} not found on LC ${lcId}`);
    }

    const [updated] = await this.db
      .update(schema.lcRequiredDocuments)
      .set({ isReceived })
      .where(
        (and as any)(
          eq(schema.lcRequiredDocuments.id, docId),
          eq(schema.lcRequiredDocuments.lcId, lcId),
        ),
      )
      .returning();

    return updated;
  }
}
