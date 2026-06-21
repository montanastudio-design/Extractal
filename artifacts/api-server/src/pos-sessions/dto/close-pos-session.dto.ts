import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, Min, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Used for both closeSession (OPEN → CLOSED) and forceClose (OPEN → FORCED_CLOSE).
 *
 * closingFloat is REQUIRED in both cases.
 * Administrative force-close still requires physical cash counting and reconciliation.
 * The system must never create a FORCED_CLOSE session without a closingFloat value.
 */
export class ClosePosSessionDto {
  @ApiProperty({
    example: 720.50,
    description:
      'Actual cash counted in the drawer at close. Required for both normal close ' +
      'and administrative force-close — reconciliation must always be recorded.',
    minimum: 0,
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  closingFloat: number;

  @ApiPropertyOptional({
    example: 'End of day — float verified by manager',
    description: 'Optional closing notes or discrepancy explanation.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
