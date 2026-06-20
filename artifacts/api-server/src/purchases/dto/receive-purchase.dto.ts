import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsUUID, IsInt, IsString, IsOptional, IsDateString, Min, MinLength, MaxLength, Matches,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ReceivePurchaseDto {
  @ApiProperty({ description: 'Purchase Item ID to receive against' })
  @IsUUID()
  purchaseItemId: string;

  @ApiProperty({ description: 'Location ID where stock will be stored' })
  @IsUUID()
  locationId: string;

  @ApiProperty({ example: 40, description: 'Quantity actually received. Must be >= 1.', minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantityReceived: number;

  @ApiProperty({ example: 'LOT-2024-006', description: 'Lot code for this batch of received stock' })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  @Matches(/^[A-Z0-9_-]+$/i, { message: 'Lot code must be alphanumeric (dashes and underscores allowed)' })
  lotCode: string;

  @ApiPropertyOptional({ example: 'PO-2024-0045' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  supplierReference?: string;

  @ApiProperty({ example: '2024-06-20T09:00:00Z', description: 'Date/time goods were physically received' })
  @IsDateString()
  receivedDate: string;

  @ApiPropertyOptional({ example: 'All units inspected — good condition' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
