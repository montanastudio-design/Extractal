import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, MinLength, MaxLength, IsEnum } from 'class-validator';
import { CashRegisterStatus } from '@prisma/client';

export class UpdateCashRegisterDto {
  @ApiPropertyOptional({ example: 'Register 1 — Main Counter Updated' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ enum: CashRegisterStatus, example: CashRegisterStatus.ACTIVE })
  @IsOptional()
  @IsEnum(CashRegisterStatus, { message: 'status must be ACTIVE or INACTIVE' })
  status?: CashRegisterStatus;
}
