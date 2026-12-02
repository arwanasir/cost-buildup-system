import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsUUID,
  IsString,
  IsOptional,
  IsDateString,
  IsNumber,
  IsPositive,
  Length,
  IsBoolean,
  IsIn,
} from 'class-validator';

export class CreateCostEntryDto {
  @IsUUID()
  @IsOptional()
  @ApiProperty()
  shipmentId?: string;

  @IsUUID()
  @ApiProperty()
  costCategoryId!: string;

  @IsString()
  @IsOptional()
  @ApiProperty()
  costSubcategory?: string;

  @IsString()
  @ApiProperty()
  providerName!: string;

  @IsString()
  @ApiProperty()
  invoiceNumber!: string;

  @IsDateString()
  @ApiProperty()
  invoiceDate!: string;

  @IsNumber()
  @IsPositive()
  @ApiProperty()
  amountForeign!: number;

  @IsNumber()
  @IsPositive()
  @IsOptional()
  @ApiProperty()
  amountEtb?: number;

  @IsString()
  @Length(3, 3)
  @ApiProperty()
  currency!: string;

  @IsNumber()
  @IsPositive()
  @ApiProperty()
  fxRate!: number;

  @IsString()
  @IsOptional()
  @IsIn([
    'by_value',
    'by_weight',
    'by_volume',
    'by_quantity',
    'equal_split',
    'item_specific',
    'manual',
  ])
  @ApiProperty()
  allocationMethod?: string;

  // Multipart uploads deliver booleans as the strings 'true'/'false'.
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  @ApiProperty()
  isEstimated!: boolean;

  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  @IsOptional()
  @ApiProperty({
    required: false,
    description:
      'Insurance only: the premium is already included in the supplier CI value. Recorded as evidence but excluded from landed-cost totals.',
  })
  includedInInvoice?: boolean;

  @IsString()
  @IsOptional()
  @ApiProperty()
  attachment?: string;
}
