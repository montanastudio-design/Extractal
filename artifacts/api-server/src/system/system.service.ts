import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class SystemService {
  constructor(private readonly prisma: PrismaService) {}

  async getHealth() {
    let dbStatus = 'ok';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      dbStatus = 'error';
    }

    return {
      status: dbStatus === 'ok' ? 'healthy' : 'degraded',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      services: {
        api: 'ok',
        database: dbStatus,
      },
    };
  }

  getInfo() {
    return {
      name: 'Gravity Zero',
      description: 'Enterprise Business Management Platform',
      version: '1.0.0',
      phase: 'Phase 1 — Foundation Architecture',
      environment: process.env.NODE_ENV || 'development',
    };
  }
}
