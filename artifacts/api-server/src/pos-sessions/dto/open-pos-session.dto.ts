import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsUUID, IsNumber, IsOptional, IsString, Min, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';

export class OpenPosSessionDto {
  @ApiProperty({
    description:
      'Cash register to open the session on — must be ACTIVE with no existing OPEN session.',
    example: 'uuid-of-cash-register',
  })
  @IsUUID()
  cashRegisterId: string;

  @ApiProperty({
    example: 500.00,
    description: 'Opening cash float placed in the drawer before the shift begins.',
    minimum: 0,
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  openingFloat: number;

  @ApiPropertyOptional({
    example: 'Morning shift — till counted by supervisor',
    description: 'Optional opening notes.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
