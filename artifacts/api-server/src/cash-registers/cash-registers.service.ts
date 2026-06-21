import { Injectable } from '@nestjs/common';
import { UnitType, CashRegisterStatus } from '@prisma/client';
import { CashRegistersRepository } from './cash-registers.repository';
import { UnitsRepository } from '../units/units.repository';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../database/prisma.service';
import { CreateCashRegisterDto } from './dto/create-cash-register.dto';
import { UpdateCashRegisterDto } from './dto/update-cash-register.dto';
import { QueryCashRegisterDto } from './dto/query-cash-register.dto';
import { LoggingService } from '../logging/logging.service';
import {
  NotFoundException,
  ConflictException,
  ValidationException,
} from '../common/exceptions/business.exception';

@Injectable()
export class CashRegistersService {
  constructor(
    private readonly cashRegistersRepository: CashRegistersRepository,
    private readonly unitsRepository: UnitsRepository,
    private readonly eventsService: EventsService,
    private readonly prisma: PrismaService,
    private readonly logger: LoggingService,
  ) {}

  async findAll(query: QueryCashRegisterDto) {
    return this.cashRegistersRepository.findAll(query);
  }

  async findById(id: string) {
    const register = await this.cashRegistersRepository.findById(id);
    if (!register) throw new NotFoundException('CashRegister', id);
    return register;
  }

  async findByUnit(unitId: string) {
    return this.cashRegistersRepository.findByUnit(unitId);
  }

  async create(dto: CreateCashRegisterDto, userId?: string) {
    // Validate unit exists
    const unit = await this.unitsRepository.findById(dto.unitId);
    if (!unit) throw new NotFoundException('Unit', dto.unitId);

    // Warehouses cannot have cash registers
    if (unit.type === UnitType.WAREHOUSE) {
      throw new ValidationException({
        unitId: 'Cash registers can only belong to BRANCH or ECOMMERCE units. Warehouses do not perform sales.',
      });
    }

    // Check code uniqueness (globally unique)
    const existing = await this.cashRegistersRepository.findByCode(dto.code);
    if (existing) {
      throw new ConflictException(`Cash register with code '${dto.code.toUpperCase()}' already exists`);
    }

    const register = await this.cashRegistersRepository.create(dto);

    await this.audit('CREATE', 'cash_register', register.id, null, register, userId);

    this.eventsService.publish(
      this.eventsService.createEvent('cash-register.created', 'CashRegister', register.id, {
        unitId: register.unitId,
        code: register.code,
        name: register.name,
        unitType: unit.type,
      }, { userId }),
    );

    this.logger.log(`CashRegister created: ${register.code} in unit ${dto.unitId}`, 'CashRegistersService');
    return register;
  }

  async update(id: string, dto: UpdateCashRegisterDto, userId?: string) {
    const register = await this.findById(id);

    const updated = await this.cashRegistersRepository.update(id, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
    });

    await this.audit('UPDATE', 'cash_register', id, register, updated, userId);

    this.eventsService.publish(
      this.eventsService.createEvent('cash-register.updated', 'CashRegister', id, { changes: dto }, { userId }),
    );

    this.logger.log(`CashRegister updated: ${register.code}`, 'CashRegistersService');
    return updated;
  }

  async activate(id: string, userId?: string) {
    return this.update(id, { status: CashRegisterStatus.ACTIVE }, userId);
  }

  async deactivate(id: string, userId?: string) {
    return this.update(id, { status: CashRegisterStatus.INACTIVE }, userId);
  }

  async delete(id: string, userId?: string) {
    const register = await this.findById(id);

    // Guard: prevent deletion of registers with associated POS sessions.
    // The DB enforces this via onDelete: Restrict on pos_sessions.cashRegisterId,
    // but we catch it here first to produce a clean ConflictException instead
    // of surfacing a raw Prisma FK constraint error (P2003) as HTTP 500.
    const sessionCount = await this.prisma.posSession.count({
      where: { cashRegisterId: id },
    });
    if (sessionCount > 0) {
      throw new ConflictException(
        `Cannot delete cash register '${register.code}' — it has ${sessionCount} associated POS session(s)`,
      );
    }

    await this.cashRegistersRepository.delete(id);
    await this.audit('DELETE', 'cash_register', id, register, null, userId);
    this.logger.log(`CashRegister deleted: ${register.code}`, 'CashRegistersService');
  }

  private async audit(
    action: string,
    resource: string,
    resourceId: string,
    oldData: any,
    newData: any,
    userId?: string,
  ) {
    await this.prisma.auditLog.create({
      data: {
        action,
        resource,
        resourceId,
        oldData: oldData ? JSON.parse(JSON.stringify(oldData)) : undefined,
        newData: newData ? JSON.parse(JSON.stringify(newData)) : undefined,
        userId: userId ?? null,
      },
    });
  }
}
