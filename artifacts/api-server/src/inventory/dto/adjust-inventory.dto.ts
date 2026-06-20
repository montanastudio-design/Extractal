import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsUUID, IsInt, IsString, IsOptional, IsEnum, Min } from 'class-validator';
import { Type } from 'class-transformer';

export enum AdjustmentDirection {
  POSITIVE = 'POSITIVE',
  NEGATIVE = 'NEGATIVE',
}

export class AdjustInventoryDto {
  @ApiProperty({ description: 'Variant ID to adjust' })
  @IsUUID()
  variantId: string;

  @ApiProperty({ description: 'Location ID where adjustment occurs' })
  @IsUUID()
  locationId: string;

  @ApiProperty({
    enum: AdjustmentDirection,
    example: AdjustmentDirection.POSITIVE,
    description: 'POSITIVE increases stock. NEGATIVE decreases stock using FIFO lot consumption.',
  })
  @IsEnum(AdjustmentDirection)
  direction: AdjustmentDirection;

  @ApiProperty({ example: 10, description: 'Number of units to adjust. Must be >= 1.', minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity: number;

  @ApiPropertyOptional({ example: 'Recount after stocktake — found extra units' })
  @IsOptional()
  @IsString()
  notes?: string;
}
