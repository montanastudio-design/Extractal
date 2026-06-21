import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsUUID,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  Max,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export class AddSaleItemDto {
  @ApiProperty({ description: 'Product variant to add to the sale' })
  @IsUUID()
  variantId: string;

  @ApiProperty({
    example: 2.5,
    description:
      'Number of units to sell. Supports decimal quantities (e.g. 0.5 kg). Must be > 0.',
    minimum: 0.0001,
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001)
  quantity: number;

  @ApiProperty({
    example: 14.99,
    description: 'Selling price per unit. Must be >= 0.',
    minimum: 0,
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  unitPrice: number;

  @ApiPropertyOptional({
    example: 1.00,
    description: 'Line-level discount in currency units. Must be >= 0.',
    minimum: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  discountAmount?: number;

  @ApiPropertyOptional({
    example: 0.15,
    description: 'Tax rate as a decimal fraction (e.g. 0.15 = 15%). Must be between 0 and 1.',
    minimum: 0,
    maximum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(1)
  taxRate?: number;

  @ApiPropertyOptional({
    example: 'Blueberry Ice — 50 mg',
    description: 'Optional line-level note',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
