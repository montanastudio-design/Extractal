import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, MinLength, MaxLength, IsEnum } from 'class-validator';
import { UnitStatus } from '@prisma/client';

export class UpdateUnitDto {
  @ApiPropertyOptional({ example: 'Main Branch Updated' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ example: 'Updated description' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ enum: UnitStatus, example: UnitStatus.ACTIVE })
  @IsOptional()
  @IsEnum(UnitStatus, { message: 'status must be ACTIVE or INACTIVE' })
  status?: UnitStatus;
}
