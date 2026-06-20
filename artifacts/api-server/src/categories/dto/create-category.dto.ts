import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsUUID, MinLength, MaxLength, Matches } from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ example: 'VAPES', description: 'Globally unique code — alphanumeric, dashes/underscores' })
  @IsString()
  @MinLength(2)
  @MaxLength(30)
  @Matches(/^[A-Z0-9_-]+$/i, { message: 'Code must be alphanumeric (dashes and underscores allowed)' })
  code: string;

  @ApiProperty({ example: 'Vapes' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ example: 'All vape products and accessories' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({
    example: 'uuid-of-parent-category',
    description: 'Optional parent category ID for hierarchy. Cannot reference itself.',
  })
  @IsOptional()
  @IsUUID()
  parentCategoryId?: string;
}
