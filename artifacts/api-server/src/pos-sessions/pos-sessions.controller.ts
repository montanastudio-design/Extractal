import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiParam,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiResponse,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
} from '@nestjs/swagger';
import { PosSessionsService } from './pos-sessions.service';
import { OpenPosSessionDto } from './dto/open-pos-session.dto';
import { ClosePosSessionDto } from './dto/close-pos-session.dto';
import { QueryPosSessionDto } from './dto/query-pos-session.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('POS Sessions')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'pos-sessions', version: '1' })
export class PosSessionsController {
  constructor(private readonly service: PosSessionsService) {}

  // ─── QUERIES ────────────────────────────────────────────────

  @Get()
  @ApiOperation({
    summary: 'List POS sessions',
    description:
      'Returns paginated POS sessions. Filter by cashRegisterId or status. ' +
      'All authenticated users may read session data.',
  })
  @ApiOkResponse({ description: 'Paginated POS session list' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  findAll(@Query() query: QueryPosSessionDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get POS session by ID',
    description: 'Returns a single POS session record with its cash register details.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'POS Session ID' })
  @ApiOkResponse({ description: 'POS session record' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findById(id);
  }

  // ─── OPEN SESSION ────────────────────────────────────────────

  @Post()
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Open a POS session',
    description:
      'Opens a new cashier session on the given cash register. ' +
      'The register must be ACTIVE and must not already have an OPEN session. ' +
      'Once open, link sales and payments to this session via posSessionId. ' +
      'Close normally via POST /pos-sessions/:id/close, or use ' +
      'POST /pos-sessions/:id/force-close for administrative override.',
  })
  @ApiCreatedResponse({ description: 'Session opened — status OPEN' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  @ApiForbiddenResponse({ description: 'Insufficient role — MANAGER or above required' })
  @ApiResponse({ status: 404, description: 'CashRegister not found' })
  @ApiResponse({ status: 409, description: 'Register already has an OPEN session' })
  @ApiResponse({ status: 422, description: 'Register is INACTIVE' })
  open(
    @Body() dto: OpenPosSessionDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.service.openSession(dto, userId);
  }

  // ─── CLOSE SESSION ───────────────────────────────────────────

  @Post(':id/close')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Close a POS session — OPEN → CLOSED',
    description:
      'Closes the session and computes cash reconciliation: ' +
      'expectedCash (openingFloat + sum of COMPLETED CASH payments for this session), ' +
      'actualCash (closingFloat entered by cashier), overage, and shortage. ' +
      'Only OPEN sessions can be closed. CLOSED and FORCED_CLOSE are terminal states.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'POS Session ID' })
  @ApiOkResponse({ description: 'Session closed with reconciliation summary' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  @ApiForbiddenResponse({ description: 'Insufficient role — MANAGER or above required' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  @ApiResponse({ status: 422, description: 'Session is not OPEN' })
  close(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ClosePosSessionDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.service.closeSession(id, dto, userId);
  }

  // ─── FORCE CLOSE ─────────────────────────────────────────────

  @Post(':id/force-close')
  @Roles('SUPER_ADMIN', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Force-close a POS session — OPEN → FORCED_CLOSE',
    description:
      'Administrative override. Transitions the session to FORCED_CLOSE without requiring ' +
      'cashier action. Use when a session is abandoned or the operator is unreachable. ' +
      'closingFloat is still required — administrative force-close requires physical cash ' +
      'counting and reconciliation. The system never creates a FORCED_CLOSE session without ' +
      'a closingFloat value. Restricted to ADMIN and above.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'POS Session ID' })
  @ApiOkResponse({ description: 'Session force-closed with reconciliation summary' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  @ApiForbiddenResponse({ description: 'Insufficient role — ADMIN or above required' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  @ApiResponse({ status: 422, description: 'Session is not OPEN' })
  forceClose(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ClosePosSessionDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.service.forceClose(id, dto, userId);
  }
}
