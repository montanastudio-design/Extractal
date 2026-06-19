import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PermissionEntity {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty() resource: string;
  @ApiProperty() action: string;
  @ApiPropertyOptional() description?: string;
  @ApiProperty() createdAt: Date;
}
