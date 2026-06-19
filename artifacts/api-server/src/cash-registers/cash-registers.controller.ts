import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CashRegistersService } from './cash-registers.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

/**
 * CashRegistersController — Phase 2 Implementation
 * Routes scaffolded and ready for Phase 2 business logic.
 */
@ApiTags('CashRegisters')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller({ path: 'cash-registers', version: '1' })
export class CashRegistersController {
  constructor(private readonly service: CashRegistersService) {}

  @Get()
  @ApiOperation({ summary: 'List cash-registers — Phase 2' })
  findAll() {
    return { message: 'CashRegisters module ready — implementation coming in Phase 2', phase: 2 };
  }
}
