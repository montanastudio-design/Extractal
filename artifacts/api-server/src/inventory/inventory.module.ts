import { Module } from '@nestjs/common';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { InventoryRepository } from './inventory.repository';
import { LotsRepository } from '../lots/lots.repository';
import { EventsModule } from '../events/events.module';

@Module({
  imports: [EventsModule],
  controllers: [InventoryController],
  providers: [InventoryService, InventoryRepository, LotsRepository],
  exports: [InventoryService, InventoryRepository],
})
export class InventoryModule {}
