import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsEnum, IsOptional, MinLength, MaxLength, Matches } from 'class-validator';
import { UnitType } from '@prisma/client';

export class CreateUnitDto {
  @ApiProperty({
    example: 'BR-001',
    description: 'Unique code — alphanumeric, dashes/underscores allowed',
  })
  @IsString()
  @MinLength(2)
  @MaxLength(20)
  @Matches(/^[A-Z0-9_-]+$/i, { message: 'Code must be alphanumeric (dashes and underscores allowed)' })
  code: string;

  @ApiProperty({ example: 'Main Branch' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ example: 'Primary retail branch downtown' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({
    enum: UnitType,
    example: UnitType.BRANCH,
    description: 'BRANCH performs sales | WAREHOUSE manages stock | ECOMMERCE sells online',
  })
  @IsEnum(UnitType, { message: 'type must be BRANCH, WAREHOUSE, or ECOMMERCE' })
  type: UnitType;
}
