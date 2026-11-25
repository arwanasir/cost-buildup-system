import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateRoleDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(100)
  @ApiProperty({ example: 'Import Coordinator' })
  name!: string;

  @IsString()
  @IsOptional()
  @Matches(/^[a-z][a-z0-9_]{1,48}$/, {
    message:
      'Role code must start with a lowercase letter and contain only lowercase letters, numbers, and underscores.',
  })
  @ApiPropertyOptional({ example: 'import_coordinator' })
  code?: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  @ApiPropertyOptional({
    example: 'Coordinates shipments, documents, and customs tracking',
  })
  description?: string;

  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @ApiProperty({
    type: [String],
    example: ['shipment:read', 'shipment:write', 'customs:read'],
  })
  permissions!: string[];
}
