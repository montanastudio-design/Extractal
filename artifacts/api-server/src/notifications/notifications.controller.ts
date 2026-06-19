import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { NotificationsService } from './notifications.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

/**
 * NotificationsController — Phase 2 Implementation
 * Routes scaffolded and ready for Phase 2 business logic.
 */
@ApiTags('Notifications')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller({ path: 'notifications', version: '1' })
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List notifications — Phase 2' })
  findAll() {
    return { message: 'Notifications module ready — implementation coming in Phase 2', phase: 2 };
  }
}
