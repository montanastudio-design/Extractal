import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(private readonly configService: ConfigService) {
    super({
      datasources: {
        db: {
          url: configService.get<string>('DATABASE_URL'),
        },
      },
      log: configService.get('NODE_ENV') === 'development'
        ? ['query', 'info', 'warn', 'error']
        : ['warn', 'error'],
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  /**
   * Phase 6.7 hardened cleanDatabase().
   *
   * Dual guard system:
   *   1. NODE_ENV must NOT be 'production' (primary safeguard)
   *   2. Outside of automated test suites (NODE_ENV !== 'test'), the caller must
   *      also set ALLOW_DB_RESET=true explicitly — a second independent check that
   *      prevents accidental invocation from a development shell or staging script.
   *
   * This means:
   *   - Jest test suite (NODE_ENV=test)  → allowed without extra flag
   *   - Manual dev shell                 → requires ALLOW_DB_RESET=true
   *   - Production                       → always blocked, regardless of flags
   */
  async cleanDatabase() {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'cleanDatabase() is blocked in production. This operation cannot be reversed.',
      );
    }

    if (process.env.NODE_ENV !== 'test' && process.env.ALLOW_DB_RESET !== 'true') {
      throw new Error(
        'cleanDatabase() requires ALLOW_DB_RESET=true when NODE_ENV is not "test". ' +
        'Set this variable explicitly to confirm you intend to wipe the database.',
      );
    }

    const tablenames = await this.$queryRaw<Array<{ tablename: string }>>`
      SELECT tablename FROM pg_tables WHERE schemaname='public'
    `;
    for (const { tablename } of tablenames) {
      if (tablename !== '_prisma_migrations') {
        await this.$executeRawUnsafe(`TRUNCATE TABLE "public"."${tablename}" CASCADE;`);
      }
    }
  }
}
