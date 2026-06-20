import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(params: { page?: number; limit?: number; search?: string } = {}) {
    const { page = 1, limit = 20, search } = params;
    const skip = (page - 1) * limit;
    const where = search
      ? {
          OR: [
            { email: { contains: search, mode: 'insensitive' as const } },
            { firstName: { contains: search, mode: 'insensitive' as const } },
            { lastName: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {};
    const [data, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { userUnits: { include: { role: { include: { rolePermissions: { include: { permission: true } } } } } } },
      }),
      this.prisma.user.count({ where }),
    ]);
    return { data, total };
  }

  async findById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      include: { userUnits: { include: { role: { include: { rolePermissions: { include: { permission: true } } } } } } },
    });
  }

  async findByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      include: { userUnits: { include: { role: { include: { rolePermissions: { include: { permission: true } } } } } } },
    });
  }

  async create(data: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    isActive?: boolean;
  }) {
    return this.prisma.user.create({ data });
  }

  async update(id: string, data: Partial<{
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    isActive: boolean;
  }>) {
    return this.prisma.user.update({ where: { id }, data });
  }

  /**
   * Phase 6.7: soft-deactivate instead of physical delete.
   * Preserves audit log actor identity (AuditLog.userId remains valid).
   */
  async deactivate(id: string) {
    return this.prisma.user.update({
      where: { id },
      data: { isActive: false },
    });
  }
}
