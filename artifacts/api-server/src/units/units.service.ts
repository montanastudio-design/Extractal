import { Injectable } from '@nestjs/common';
import { UnitStatus } from '@prisma/client';
import { UnitsRepository } from './units.repository';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../database/prisma.service';
import { CreateUnitDto } from './dto/create-unit.dto';
import { UpdateUnitDto } from './dto/update-unit.dto';
import { QueryUnitDto } from './dto/query-unit.dto';
import { LoggingService } from '../logging/logging.service';
import {
  NotFoundException,
  ConflictException,
} from '../common/exceptions/business.exception';

@Injectable()
export class UnitsService {
  constructor(
    private readonly unitsRepository: UnitsRepository,
    private readonly eventsService: EventsService,
    private readonly prisma: PrismaService,
    private readonly logger: LoggingService,
  ) {}

  async findAll(query: QueryUnitDto) {
    return this.unitsRepository.findAll(query);
  }

  async findById(id: string) {
    const unit = await this.unitsRepository.findById(id);
    if (!unit) throw new NotFoundException('Unit', id);
    return unit;
  }

  async findByType(type: string) {
    return this.unitsRepository.findByType(type as any);
  }

  async create(dto: CreateUnitDto, userId?: string) {
    const existing = await this.unitsRepository.findByCode(dto.code);
    if (existing) {
      throw new ConflictException(`Unit with code '${dto.code.toUpperCase()}' already exists`);
    }

    const unit = await this.unitsRepository.create(dto);

    // Audit
    await this.audit('CREATE', 'unit', unit.id, null, unit, userId);

    // Event
    this.eventsService.publish(
      this.eventsService.createEvent('unit.created', 'Unit', unit.id, {
        code: unit.code,
        name: unit.name,
        type: unit.type,
      }, { userId }),
    );

    this.logger.log(`Unit created: ${unit.code} (${unit.type})`, 'UnitsService');
    return unit;
  }

  async update(id: string, dto: UpdateUnitDto, userId?: string) {
    const unit = await this.findById(id);

    const updated = await this.unitsRepository.update(id, dto);

    // Audit
    await this.audit('UPDATE', 'unit', id, unit, updated, userId);

    // Event
    this.eventsService.publish(
      this.eventsService.createEvent('unit.updated', 'Unit', id, {
        changes: dto,
      }, { userId }),
    );

    this.logger.log(`Unit updated: ${unit.code}`, 'UnitsService');
    return updated;
  }

  async deactivate(id: string, userId?: string) {
    return this.update(id, { status: UnitStatus.INACTIVE }, userId);
  }

  async activate(id: string, userId?: string) {
    return this.update(id, { status: UnitStatus.ACTIVE }, userId);
  }

  async delete(id: string, userId?: string) {
    const unit = await this.findById(id);

    const [locationCount, registerCount] = await Promise.all([
      this.unitsRepository.countLocations(id),
      this.unitsRepository.countCashRegisters(id),
    ]);
    if (locationCount > 0 || registerCount > 0) {
      throw new ConflictException(
        `Cannot delete unit '${unit.code}': it still has associated locations or cash registers`,
      );
    }

    await this.unitsRepository.delete(id);
    await this.audit('DELETE', 'unit', id, unit, null, userId);
    this.logger.log(`Unit deleted: ${unit.code}`, 'UnitsService');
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
