import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class PermissionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    return this.prisma.permission.findMany({ orderBy: [{ resource: 'asc' }, { action: 'asc' }] });
  }

  async findById(id: string) {
    return this.prisma.permission.findUnique({ where: { id } });
  }

  async findByName(name: string) {
    return this.prisma.permission.findUnique({ where: { name } });
  }

  async create(data: { name: string; description?: string; resource: string; action: string }) {
    return this.prisma.permission.create({ data });
  }

  async delete(id: string) {
    return this.prisma.permission.delete({ where: { id } });
  }
}
