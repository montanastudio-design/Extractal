import { Injectable } from '@nestjs/common';
import { LocationsRepository } from './locations.repository';
import { UnitsRepository } from '../units/units.repository';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../database/prisma.service';
import { CreateLocationDto } from './dto/create-location.dto';
import { UpdateLocationDto } from './dto/update-location.dto';
import { QueryLocationDto } from './dto/query-location.dto';
import { LoggingService } from '../logging/logging.service';
import {
  NotFoundException,
  ConflictException,
  ValidationException,
} from '../common/exceptions/business.exception';

@Injectable()
export class LocationsService {
  constructor(
    private readonly locationsRepository: LocationsRepository,
    private readonly unitsRepository: UnitsRepository,
    private readonly eventsService: EventsService,
    private readonly prisma: PrismaService,
    private readonly logger: LoggingService,
  ) {}

  async findAll(query: QueryLocationDto) {
    return this.locationsRepository.findAll(query);
  }

  async findById(id: string) {
    const location = await this.locationsRepository.findById(id);
    if (!location) throw new NotFoundException('Location', id);
    return location;
  }

  async create(dto: CreateLocationDto, userId?: string) {
    const unit = await this.unitsRepository.findById(dto.unitId);
    if (!unit) throw new NotFoundException('Unit', dto.unitId);

    const existing = await this.locationsRepository.findByUnitAndCode(dto.unitId, dto.code);
    if (existing) {
      throw new ConflictException(
        `Location with code '${dto.code.toUpperCase()}' already exists in unit '${unit.name}'`,
      );
    }

    if (dto.parentLocationId) {
      if (dto.parentLocationId === dto.unitId) {
        throw new ValidationException({ parentLocationId: 'Parent location cannot reference itself' });
      }
      const parent = await this.locationsRepository.findById(dto.parentLocationId);
      if (!parent) throw new NotFoundException('Parent location', dto.parentLocationId);
      if (parent.unitId !== dto.unitId) {
        throw new ValidationException({
          parentLocationId: 'Parent location must belong to the same unit',
        });
      }
    }

    const location = await this.locationsRepository.create(dto);
    await this.audit('CREATE', 'location', location.id, null, location, userId);

    this.eventsService.publish(
      this.eventsService.createEvent('location.created', 'Location', location.id, {
        unitId: location.unitId,
        code: location.code,
        name: location.name,
        parentLocationId: location.parentLocationId,
      }, { userId }),
    );

    this.logger.log(`Location created: ${location.code} in unit ${dto.unitId}`, 'LocationsService');
    return location;
  }

  async update(id: string, dto: UpdateLocationDto, userId?: string) {
    const location = await this.findById(id);

    if (dto.parentLocationId !== undefined) {
      if (dto.parentLocationId === id) {
        throw new ValidationException({ parentLocationId: 'A location cannot be its own parent' });
      }
      if (dto.parentLocationId) {
        const parent = await this.locationsRepository.findById(dto.parentLocationId);
        if (!parent) throw new NotFoundException('Parent location', dto.parentLocationId);
        if (parent.unitId !== location.unitId) {
          throw new ValidationException({
            parentLocationId: 'Parent location must belong to the same unit',
          });
        }
        const ancestors = await this.locationsRepository.getAncestors(dto.parentLocationId);
        if (ancestors.some((a) => a.id === id)) {
          throw new ValidationException({
            parentLocationId: 'Setting this parent would create a circular hierarchy',
          });
        }
      }
    }

    const updated = await this.locationsRepository.update(id, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.parentLocationId !== undefined ? { parentLocationId: dto.parentLocationId } : {}),
    });

    await this.audit('UPDATE', 'location', id, location, updated, userId);
    this.eventsService.publish(
      this.eventsService.createEvent('location.updated', 'Location', id, { changes: dto }, { userId }),
    );

    this.logger.log(`Location updated: ${location.code}`, 'LocationsService');
    return updated;
  }

  /**
   * Phase 6.7 — Soft-deactivate instead of physical delete.
   *
   * Locations anchor Inventory, InventoryMovement, and Transfer records.
   * Physical deletion would silently destroy all that history. Instead we set
   * isActive = false which hides the location from normal queries while
   * keeping every FK reference intact.
   *
   * Rules:
   *   - Active child locations must be deactivated first.
   *   - Already-inactive locations are rejected (idempotency guard).
   */
  async delete(id: string, userId?: string) {
    const location = await this.findById(id);

    if (!location.isActive) {
      throw new ConflictException(`Location '${location.code}' is already inactive`);
    }

    const activeChildCount = await this.locationsRepository.countChildren(id);
    if (activeChildCount > 0) {
      throw new ConflictException(
        `Cannot deactivate location '${location.code}': it has ${activeChildCount} active child location(s). Deactivate them first.`,
      );
    }

    const deactivated = await this.locationsRepository.deactivate(id);
    await this.audit('DEACTIVATE', 'location', id, location, deactivated, userId);

    this.eventsService.publish(
      this.eventsService.createEvent('location.deactivated', 'Location', id, {
        code: location.code,
      }, { userId }),
    );

    this.logger.log(`Location deactivated: ${location.code}`, 'LocationsService');
    return deactivated;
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
