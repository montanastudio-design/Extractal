import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { LotsService } from './lots.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

/**
 * LotsController — Phase 2 Implementation
 * Routes scaffolded and ready for Phase 2 business logic.
 */
@ApiTags('Lots')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller({ path: 'lots', version: '1' })
export class LotsController {
  constructor(private readonly service: LotsService) {}

  @Get()
  @ApiOperation({ summary: 'List lots — Phase 2' })
  findAll() {
    return { message: 'Lots module ready — implementation coming in Phase 2', phase: 2 };
  }
}
