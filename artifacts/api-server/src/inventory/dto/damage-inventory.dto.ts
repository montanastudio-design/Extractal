import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsUUID, IsInt, IsString, IsOptional, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class DamageInventoryDto {
  @ApiProperty({ description: 'Variant ID of the damaged items' })
  @IsUUID()
  variantId: string;

  @ApiProperty({ description: 'Location ID where damage occurred' })
  @IsUUID()
  locationId: string;

  @ApiProperty({ example: 3, description: 'Number of units damaged. Must be >= 1.', minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity: number;

  @ApiProperty({ example: 'Water damage from roof leak in Shelf A', description: 'Required reason for damage' })
  @IsString()
  notes: string;
}
