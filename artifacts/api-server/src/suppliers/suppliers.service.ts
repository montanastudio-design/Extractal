import { Injectable } from '@nestjs/common';
import { SuppliersRepository } from './suppliers.repository';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../database/prisma.service';
import { LoggingService } from '../logging/logging.service';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { QuerySupplierDto } from './dto/query-supplier.dto';
import {
  NotFoundException,
  ConflictException,
} from '../common/exceptions/business.exception';

@Injectable()
export class SuppliersService {
  constructor(
    private readonly suppliersRepository: SuppliersRepository,
    private readonly eventsService: EventsService,
    private readonly prisma: PrismaService,
    private readonly logger: LoggingService,
  ) {}

  async findAll(query: QuerySupplierDto) {
    return this.suppliersRepository.findAll(query);
  }

  async findById(id: string) {
    const supplier = await this.suppliersRepository.findById(id);
    if (!supplier) throw new NotFoundException('Supplier', id);
    return supplier;
  }

  async create(dto: CreateSupplierDto, userId?: string) {
    const existing = await this.suppliersRepository.findByCode(dto.code);
    if (existing) {
      throw new ConflictException(`Supplier with code '${dto.code.toUpperCase()}' already exists`);
    }

    const supplier = await this.suppliersRepository.create(dto);

    await this.prisma.auditLog.create({
      data: {
        action: 'CREATE',
        resource: 'supplier',
        resourceId: supplier.id,
        newData: JSON.parse(JSON.stringify(supplier)),
        userId: userId ?? null,
      },
    });

    this.eventsService.publish(
      this.eventsService.createEvent('supplier.created', 'Supplier', supplier.id, {
        code: supplier.code,
        name: supplier.name,
      }, { userId }),
    );

    this.logger.log(`Supplier created: ${supplier.code} — ${supplier.name}`, 'SuppliersService');
    return supplier;
  }

  async update(id: string, dto: UpdateSupplierDto, userId?: string) {
    const supplier = await this.suppliersRepository.findById(id);
    if (!supplier) throw new NotFoundException('Supplier', id);

    if (dto.code && dto.code.toUpperCase() !== supplier.code) {
      const existing = await this.suppliersRepository.findByCode(dto.code);
      if (existing) {
        throw new ConflictException(`Supplier with code '${dto.code.toUpperCase()}' already exists`);
      }
    }

    const updated = await this.suppliersRepository.update(id, dto);

    await this.prisma.auditLog.create({
      data: {
        action: 'UPDATE',
        resource: 'supplier',
        resourceId: id,
        oldData: JSON.parse(JSON.stringify(supplier)),
        newData: JSON.parse(JSON.stringify(updated)),
        userId: userId ?? null,
      },
    });

    return updated;
  }

  async activate(id: string, userId?: string) {
    const supplier = await this.suppliersRepository.findById(id);
    if (!supplier) throw new NotFoundException('Supplier', id);
    return this.prisma.supplier.update({ where: { id }, data: { isActive: true } });
  }

  async deactivate(id: string, userId?: string) {
    const supplier = await this.suppliersRepository.findById(id);
    if (!supplier) throw new NotFoundException('Supplier', id);
    return this.prisma.supplier.update({ where: { id }, data: { isActive: false } });
  }
}
