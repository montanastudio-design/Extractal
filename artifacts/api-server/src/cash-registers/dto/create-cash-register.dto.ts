import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsUUID, MinLength, MaxLength, Matches } from 'class-validator';

export class CreateCashRegisterDto {
  @ApiProperty({
    example: 'uuid-of-unit',
    description: 'ID of the BRANCH or ECOMMERCE unit. Warehouses cannot have cash registers.',
  })
  @IsUUID()
  unitId: string;

  @ApiProperty({ example: 'CR-001', description: 'Globally unique code — alphanumeric, dashes/underscores' })
  @IsString()
  @MinLength(2)
  @MaxLength(20)
  @Matches(/^[A-Z0-9_-]+$/i, { message: 'Code must be alphanumeric (dashes and underscores allowed)' })
  code: string;

  @ApiProperty({ example: 'Register 1 — Main Counter' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;
}
