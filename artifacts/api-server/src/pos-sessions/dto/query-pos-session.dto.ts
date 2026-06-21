import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID, IsEnum, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { PosSessionStatus } from '@prisma/client';

export class QueryPosSessionDto {
  @ApiPropertyOptional({ description: 'Filter by cash register' })
  @IsOptional()
  @IsUUID()
  cashRegisterId?: string;

  @ApiPropertyOptional({
    enum: PosSessionStatus,
    description: 'Filter by session lifecycle status',
  })
  @IsOptional()
  @IsEnum(PosSessionStatus)
  status?: PosSessionStatus;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
