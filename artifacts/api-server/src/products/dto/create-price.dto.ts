import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsBoolean, IsInt, IsNumber, Min, MinLength, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';

export class CreatePriceDto {
  @ApiProperty({ example: 'Unit Price', description: 'Name of this price tier' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @ApiProperty({
    example: 1,
    description: 'Minimum quantity for this price tier to apply. Must be >= 1.',
    minimum: 1,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  minimumQuantity: number;

  @ApiProperty({
    example: 9.99,
    description: 'Sale price. Must be > 0.',
    minimum: 0.01,
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001)
  price: number;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
