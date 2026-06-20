import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsUUID, IsInt, IsUrl, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateImageDto {
  @ApiPropertyOptional({ description: 'Product ID — required if variantId not provided' })
  @IsOptional()
  @IsUUID()
  productId?: string;

  @ApiPropertyOptional({ description: 'Variant ID — required if productId not provided' })
  @IsOptional()
  @IsUUID()
  variantId?: string;

  @ApiProperty({ example: 'https://cdn.example.com/images/geek-bar-pulse.jpg' })
  @IsString()
  @IsUrl({}, { message: 'url must be a valid URL' })
  url: string;

  @ApiPropertyOptional({ example: 0, description: 'Display order (lower = first)', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
