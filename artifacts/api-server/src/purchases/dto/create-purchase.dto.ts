import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsUUID, IsDateString, IsOptional, IsString, IsArray,
  IsInt, IsNumber, Min, MinLength, ValidateNested, MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreatePurchaseItemDto {
  @ApiProperty({ description: 'Variant ID to order' })
  @IsUUID()
  variantId: string;

  @ApiProperty({ example: 100, description: 'Number of units ordered. Must be >= 1.', minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  orderedQuantity: number;

  @ApiProperty({ example: 4.50, description: 'Agreed unit cost for this item. Must be > 0.', minimum: 0.0001 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001, { message: 'unitCost must be greater than 0' })
  unitCost: number;

  @ApiPropertyOptional({ example: 'Blueberry Ice flavor' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class CreatePurchaseDto {
  @ApiProperty({ description: 'Supplier ID' })
  @IsUUID()
  supplierId: string;

  @ApiProperty({ example: '2024-06-15T00:00:00Z', description: 'Date the purchase order was issued' })
  @IsDateString()
  purchaseDate: string;

  @ApiPropertyOptional({ example: '2024-07-01T00:00:00Z', description: 'Expected delivery date' })
  @IsOptional()
  @IsDateString()
  expectedDate?: string;

  @ApiPropertyOptional({ example: 'Q2 restocking order' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiProperty({ type: [CreatePurchaseItemDto], description: 'Line items — at least one required' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseItemDto)
  items: CreatePurchaseItemDto[];
}
