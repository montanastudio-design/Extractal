import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString, IsOptional, IsEmail, MaxLength, MinLength, Matches,
} from 'class-validator';

export class CreateSupplierDto {
  @ApiProperty({ example: 'SUP-GEEKBAR', description: 'Unique supplier code (alphanumeric, dashes/underscores allowed)' })
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  @Matches(/^[A-Z0-9_-]+$/i, { message: 'Code must be alphanumeric (dashes and underscores allowed)' })
  code: string;

  @ApiProperty({ example: 'Geek Bar Distributors' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional({ example: 'Geek Bar International Ltd.' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  businessName?: string;

  @ApiPropertyOptional({ example: '12-3456789' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  taxId?: string;

  @ApiPropertyOptional({ example: 'orders@geekbar.com' })
  @IsOptional()
  @IsEmail()
  @MaxLength(120)
  email?: string;

  @ApiPropertyOptional({ example: '+1-800-555-0100' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional({ example: '123 Trade Park, Miami FL 33101' })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  address?: string;

  @ApiPropertyOptional({ example: 'John Smith' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  contactPerson?: string;

  @ApiPropertyOptional({ example: 'Net-30 payment terms. Minimum order $500.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
