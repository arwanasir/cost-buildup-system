import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsPositive,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';

export class CreateSupplierPaymentDto {
  @IsUUID()
  @IsNotEmpty()
  @ApiProperty({ format: 'uuid' })
  supplierBankAccountId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @ApiProperty({ example: 'INV-2026-001' })
  invoiceReference!: string;

  @IsDateString()
  @IsNotEmpty()
  @ApiProperty({ example: '2026-12-01' })
  paymentDate!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @IsPositive()
  @ApiProperty({ example: 1500 })
  amount!: number;

  @IsString()
  @Length(3, 3)
  @IsNotEmpty()
  @ApiProperty({ example: 'USD' })
  currency!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  @ApiProperty({ example: 'FT-2026-88412' })
  bankPaymentReference!: string;
}
