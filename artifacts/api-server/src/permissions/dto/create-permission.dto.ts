import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional } from 'class-validator';

export class CreatePermissionDto {
  @ApiProperty({ example: 'users:read' })
  @IsString()
  name: string;

  @ApiProperty({ example: 'users' })
  @IsString()
  resource: string;

  @ApiProperty({ example: 'read' })
  @IsString()
  action: string;

  @ApiPropertyOptional({ example: 'Read user records' })
  @IsOptional()
  @IsString()
  description?: string;
}
