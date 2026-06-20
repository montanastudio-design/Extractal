import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsUUID, IsBoolean, MinLength, MaxLength, Matches } from 'class-validator';

export class CreateProductDto {
  @ApiPropertyOptional({ description: 'Category ID (optional)' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiProperty({ example: 'GEEK-BAR-PULSE', description: 'Globally unique product code' })
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  @Matches(/^[A-Z0-9_-]+$/i, { message: 'Code must be alphanumeric (dashes and underscores allowed)' })
  code: string;

  @ApiProperty({ example: 'Geek Bar Pulse' })
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name: string;

  @ApiPropertyOptional({ example: 'Disposable vape device with 15000 puffs' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ example: 'Geek Bar' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  brand?: string;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ example: true, default: true })
  @IsOptional()
  @IsBoolean()
  isSellable?: boolean;
}
