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
import { PaymentsService } from './payments.service';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { QueryPaymentDto } from './dto/query-payment.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';

@ApiTags('Payments')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'payments', version: '1' })
export class PaymentsController {
  constructor(private readonly service: PaymentsService) {}

  // ─── QUERIES ────────────────────────────────────────────────

  @Get()
  @ApiOperation({
    summary: 'List payments',
    description:
      'Returns paginated payments. Filter by saleId, posSessionId, status, or paymentMethod. ' +
      'All authenticated users may read payments.',
  })
  @ApiOkResponse({ description: 'Paginated payment list' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  findAll(@Query() query: QueryPaymentDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get payment by ID',
    description: 'Returns a single payment record.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Payment ID' })
  @ApiOkResponse({ description: 'Payment record' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  @ApiResponse({ status: 404, description: 'Payment not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findById(id);
  }

  // ─── CREATE ──────────────────────────────────────────────────

  @Post()
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @ApiOperation({
    summary: 'Create payment (PENDING)',
    description:
      'Creates a new payment in PENDING status against a CONFIRMED sale. ' +
      'Settle it via POST /payments/:id/process, or mark it rejected via POST /payments/:id/fail. ' +
      'Once sufficient COMPLETED payments cover the sale total, call POST /sales/:id/complete.',
  })
  @ApiCreatedResponse({ description: 'Payment created in PENDING status' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  @ApiForbiddenResponse({ description: 'Insufficient role — ADMIN or above required' })
  @ApiResponse({ status: 404, description: 'Sale or PosSession not found' })
  @ApiResponse({ status: 422, description: 'Sale is not CONFIRMED, amount <= 0, or POS session not OPEN' })
  create(
    @Body() dto: CreatePaymentDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.service.createPayment(
      {
        saleId:        dto.saleId,
        paymentMethod: dto.paymentMethod,
        amount:        dto.amount,
        posSessionId:  dto.posSessionId,
        reference:     dto.reference,
        notes:         dto.notes,
      },
      userId,
    );
  }

  // ─── STATE TRANSITIONS ───────────────────────────────────────

  @Post(':id/process')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Process payment — PENDING → COMPLETED',
    description:
      'Settles a PENDING payment. Sets status to COMPLETED and stamps processedAt with the current timestamp. ' +
      'Only PENDING → COMPLETED is a valid transition; all other current statuses are rejected.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Payment ID' })
  @ApiOkResponse({ description: 'Payment advanced to COMPLETED status with processedAt stamped' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  @ApiForbiddenResponse({ description: 'Insufficient role — ADMIN or above required' })
  @ApiResponse({ status: 404, description: 'Payment not found' })
  @ApiResponse({ status: 422, description: 'Payment is not in PENDING status' })
  process(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.service.processPayment(id, userId);
  }

  @Post(':id/fail')
  @Roles('SUPER_ADMIN', 'ADMIN', 'MANAGER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Fail payment — PENDING → FAILED',
    description:
      'Marks a PENDING payment as FAILED — e.g. card declined or bank transfer rejected. ' +
      'processedAt is not stamped (payment was never settled). ' +
      'Only PENDING → FAILED is a valid transition; all other current statuses are rejected.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Payment ID' })
  @ApiOkResponse({ description: 'Payment advanced to FAILED status' })
  @ApiUnauthorizedResponse({ description: 'JWT token missing or invalid' })
  @ApiForbiddenResponse({ description: 'Insufficient role — ADMIN or above required' })
  @ApiResponse({ status: 404, description: 'Payment not found' })
  @ApiResponse({ status: 422, description: 'Payment is not in PENDING status' })
  fail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.service.failPayment(id, userId);
  }
}
