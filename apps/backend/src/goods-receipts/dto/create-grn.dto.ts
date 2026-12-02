import { ApiProperty } from '@nestjs/swagger';
import {
  IsUUID,
  IsDateString,
  IsString,
  IsArray,
  ValidateNested,
  IsNumber,
  IsOptional,
  Min,
  IsIn,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateGrnItemDto {
  @IsUUID()
  @ApiProperty()
  shipmentItemId!: string;

  @IsNumber()
  @Min(0)
  @ApiProperty()
  receivedQuantity!: number;

  @IsIn(['pending', 'accepted', 'rejected', 'accepted_with_conditions'])
  @ApiProperty()
  inspectionResult!: string;

  @IsNumber()
  @Min(0)
  @ApiProperty()
  acceptedQuantity!: number;

  @IsNumber()
  @Min(0)
  @ApiProperty()
  rejectedQuantity!: number;

  @IsOptional()
  @IsString()
  @ApiProperty()
  rejectionReason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @ApiProperty({
    required: false,
    description:
      'Lot / batch reference posted to Inventory. Defaults to the GRN number.',
  })
  lotBatchReference?: string;
}

export class CreateGrnDto {
  @IsUUID()
  @ApiProperty()
  shipmentId!: string;

  @IsDateString()
  @ApiProperty()
  receiptDate!: string;

  @IsString()
  @ApiProperty()
  warehouseLocation!: string;

  @IsOptional()
  @IsUUID()
  @ApiProperty()
  inspectedBy?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateGrnItemDto)
  @ApiProperty()
  items!: CreateGrnItemDto[];
}
