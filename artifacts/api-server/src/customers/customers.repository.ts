import { Injectable } from '@nestjs/common';
import { CustomerType, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

export interface QueryCustomerParams {
  search?: string;
  isActive?: boolean;
  customerType?: CustomerType;
  page?: number;
  limit?: number;
}

@Injectable()
export class CustomersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(params: QueryCustomerParams = {}) {
    const { search, isActive, customerType, page = 1, limit = 20 } = params;
    const skip = (page - 1) * limit;

    const where: Prisma.CustomerWhereInput = {
      ...(isActive !== undefined ? { isActive } : {}),
      ...(customerType ? { customerType } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { code: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.customer.count({ where }),
    ]);

    return { data, total, page, limit };
  }

  async findById(id: string) {
    return this.prisma.customer.findUnique({ where: { id } });
  }

  async findByCode(code: string) {
    return this.prisma.customer.findUnique({ where: { code: code.toUpperCase() } });
  }

  async findByTaxId(taxId: string) {
    return this.prisma.customer.findFirst({ where: { taxId } });
  }

  async create(data: {
    code: string;
    name: string;
    customerType?: CustomerType;
    taxId?: string;
    email?: string;
    phone?: string;
    address?: string;
    notes?: string;
    isActive?: boolean;
  }) {
    return this.prisma.customer.create({
      data: {
        code: data.code.toUpperCase(),
        name: data.name,
        customerType: data.customerType ?? 'INDIVIDUAL',
        taxId: data.taxId ?? null,
        email: data.email ?? null,
        phone: data.phone ?? null,
        address: data.address ?? null,
        notes: data.notes ?? null,
        isActive: data.isActive ?? true,
      },
    });
  }

  async update(
    id: string,
    data: Partial<{
      name: string;
      customerType: CustomerType;
      taxId: string | null;
      email: string | null;
      phone: string | null;
      address: string | null;
      notes: string | null;
      isActive: boolean;
    }>,
  ) {
    return this.prisma.customer.update({ where: { id }, data });
  }
}
