import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsUUID, IsDateString, IsOptional, IsString, IsArray,
  IsInt, Min, MaxLength, ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateTransferItemDto {
  @ApiProperty({ description: 'Variant ID to transfer' })
  @IsUUID()
  variantId: string;

  @ApiProperty({ example: 25, description: 'Number of units to transfer. Must be >= 1.', minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity: number;

  @ApiPropertyOptional({ example: 'Handle with care' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class CreateTransferDto {
  @ApiProperty({ description: 'Source location ID (where stock leaves from)' })
  @IsUUID()
  sourceLocationId: string;

  @ApiProperty({ description: 'Destination location ID (where stock arrives)' })
  @IsUUID()
  destinationLocationId: string;

  @ApiProperty({ example: '2024-07-01T08:00:00Z', description: 'Intended transfer date' })
  @IsDateString()
  transferDate: string;

  @ApiPropertyOptional({ example: 'Seasonal rebalancing — moving excess to branch store' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiProperty({ type: [CreateTransferItemDto], description: 'Line items — at least one required' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateTransferItemDto)
  items: CreateTransferItemDto[];
}
