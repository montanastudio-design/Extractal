import { Module } from '@nestjs/common';
import { TransfersController } from './transfers.controller';
import { TransfersService } from './transfers.service';
import { TransfersRepository } from './transfers.repository';
import { LotsModule } from '../lots/lots.module';
import { InventoryModule } from '../inventory/inventory.module';
import { EventsModule } from '../events/events.module';

@Module({
  imports: [EventsModule, LotsModule, InventoryModule],
  controllers: [TransfersController],
  providers: [TransfersService, TransfersRepository],
  exports: [TransfersService],
})
export class TransfersModule {}
