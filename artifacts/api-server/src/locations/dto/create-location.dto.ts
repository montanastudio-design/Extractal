import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsUUID, MinLength, MaxLength, Matches } from 'class-validator';

export class CreateLocationDto {
  @ApiProperty({ example: 'uuid-of-unit', description: 'ID of the parent unit' })
  @IsUUID()
  unitId: string;

  @ApiProperty({
    example: 'SHELF-A',
    description: 'Code unique within the unit — alphanumeric, dashes/underscores',
  })
  @IsString()
  @MinLength(2)
  @MaxLength(30)
  @Matches(/^[A-Z0-9_-]+$/i, { message: 'Code must be alphanumeric (dashes and underscores allowed)' })
  code: string;

  @ApiProperty({ example: 'Shelf A' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ example: 'Primary cold storage shelf' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({
    example: 'uuid-of-parent-location',
    description: 'Optional parent location ID for hierarchy. Cannot reference itself.',
  })
  @IsOptional()
  @IsUUID()
  parentLocationId?: string;
}
