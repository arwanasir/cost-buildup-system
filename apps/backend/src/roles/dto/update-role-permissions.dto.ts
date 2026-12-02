import { ApiProperty } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsString } from 'class-validator';

export class UpdateRolePermissionsDto {
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @ApiProperty({
    type: [String],
    example: ['po:read', 'shipment:read', 'cost:read'],
  })
  permissions!: string[];
}
