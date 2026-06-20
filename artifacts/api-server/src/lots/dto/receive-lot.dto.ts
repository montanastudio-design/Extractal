import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString, IsUUID, IsOptional, IsInt, IsNumber,
  IsDateString, Min, MinLength, MaxLength, Matches,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ReceiveLotDto {
  @ApiProperty({ description: 'Variant ID this lot belongs to' })
  @IsUUID()
  variantId: string;

  @ApiProperty({ description: 'Location where inventory will be stored' })
  @IsUUID()
  locationId: string;

  @ApiProperty({ example: 'LOT-2024-001', description: 'Globally unique lot code' })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  @Matches(/^[A-Z0-9_-]+$/i, { message: 'Lot code must be alphanumeric (dashes and underscores allowed)' })
  lotCode: string;

  @ApiPropertyOptional({ example: 'PO-2024-0045', description: 'Supplier purchase order or reference number' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  supplierReference?: string;

  @ApiProperty({
    example: '2024-06-15T10:00:00Z',
    description: 'Date and time the inventory was physically received',
  })
  @IsDateString()
  receivedAt: string;

  @ApiProperty({
    example: 4.50,
    description: 'Unit acquisition cost. Must be > 0. This cost is permanently preserved.',
    minimum: 0.0001,
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001, { message: 'unitCost must be greater than 0' })
  unitCost: number;

  @ApiProperty({
    example: 100,
    description: 'Number of units received. Must be >= 1.',
    minimum: 1,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1, { message: 'quantity must be at least 1' })
  quantity: number;

  @ApiPropertyOptional({ example: 'Received in good condition from supplier X' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
