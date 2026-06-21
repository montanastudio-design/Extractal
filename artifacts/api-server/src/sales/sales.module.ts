import { Module } from '@nestjs/common';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';
import { SalesRepository } from './sales.repository';
import { CustomersRepository } from '../customers/customers.repository';
import { PaymentsRepository } from '../payments/payments.repository';
import { PosSessionsRepository } from '../pos-sessions/pos-sessions.repository';
import { InventoryRepository } from '../inventory/inventory.repository';
import { LotsRepository } from '../lots/lots.repository';
import { EventsModule } from '../events/events.module';

@Module({
  imports: [EventsModule],
  controllers: [SalesController],
  providers: [
    SalesService,
    SalesRepository,
    CustomersRepository,
    PaymentsRepository,
    PosSessionsRepository,
    InventoryRepository,
    LotsRepository,
  ],
  exports: [SalesService],
})
export class SalesModule {}
