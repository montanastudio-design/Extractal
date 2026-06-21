import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsUUID,
  IsString,
  IsOptional,
  IsDateString,
  MaxLength,
} from 'class-validator';

export class CreateSaleDto {
  @ApiProperty({ description: 'Business unit conducting the sale' })
  @IsUUID()
  unitId: string;

  @ApiProperty({ description: 'Warehouse / store location stock is pulled from' })
  @IsUUID()
  sourceLocationId: string;

  @ApiPropertyOptional({ description: 'Cash register for POS flow' })
  @IsOptional()
  @IsUUID()
  cashRegisterId?: string;

  @ApiPropertyOptional({
    description: 'POS session — must be OPEN if provided',
  })
  @IsOptional()
  @IsUUID()
  posSessionId?: string;

  @ApiPropertyOptional({
    description: 'Customer ID — omit for anonymous walk-in customers',
  })
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional({
    example: '2024-06-15T09:00:00Z',
    description: 'Sale date — defaults to the current timestamp if omitted',
  })
  @IsOptional()
  @IsDateString()
  saleDate?: string;

  @ApiPropertyOptional({
    example: 'Paid cash — no receipt requested',
    description: 'Optional free-text notes on the sale',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
