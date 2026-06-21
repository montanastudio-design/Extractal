import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsUUID,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PaymentMethod } from '@prisma/client';

export class CreatePaymentDto {
  @ApiProperty({ description: 'Sale this payment is applied against — must be in CONFIRMED status' })
  @IsUUID()
  saleId: string;

  @ApiProperty({
    enum: PaymentMethod,
    description: 'Tender type — CASH, CARD, BANK_TRANSFER, or CREDIT',
  })
  @IsEnum(PaymentMethod)
  paymentMethod: PaymentMethod;

  @ApiProperty({
    example: 150.00,
    description: 'Payment amount in currency units. Must be greater than zero.',
    minimum: 0.0001,
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001)
  amount: number;

  @ApiPropertyOptional({
    description: 'POS session scope — must be OPEN if provided',
  })
  @IsOptional()
  @IsUUID()
  posSessionId?: string;

  @ApiPropertyOptional({
    example: 'AUTH-789012',
    description: 'External reference — card authorisation code, bank transfer ID, cheque number, etc.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reference?: string;

  @ApiPropertyOptional({
    example: 'Customer paid with two cards',
    description: 'Optional operator notes',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
