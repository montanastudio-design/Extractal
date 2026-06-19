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
    // Validate unit exists
    const unit = await this.unitsRepository.findById(dto.unitId);
    if (!unit) throw new NotFoundException('Unit', dto.unitId);

    // Check code uniqueness within unit
    const existing = await this.locationsRepository.findByUnitAndCode(dto.unitId, dto.code);
    if (existing) {
      throw new ConflictException(
        `Location with code '${dto.code.toUpperCase()}' already exists in unit '${unit.name}'`,
      );
    }

    // Validate parent location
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

    // Validate new parent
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
        // Prevent circular hierarchy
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

  async delete(id: string, userId?: string) {
    const location = await this.findById(id);
    const childCount = await this.locationsRepository.countChildren(id);
    if (childCount > 0) {
      throw new ConflictException(
        `Cannot delete location '${location.code}': it has ${childCount} child location(s)`,
      );
    }

    await this.locationsRepository.delete(id);
    await this.audit('DELETE', 'location', id, location, null, userId);
    this.logger.log(`Location deleted: ${location.code}`, 'LocationsService');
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
