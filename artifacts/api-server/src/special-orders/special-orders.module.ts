import { Module } from '@nestjs/common';
import { SpecialOrdersController } from './special-orders.controller';
import { SpecialOrdersService } from './special-orders.service';
import { SpecialOrdersRepository } from './special-orders.repository';

@Module({
  controllers: [SpecialOrdersController],
  providers: [SpecialOrdersService, SpecialOrdersRepository],
  exports: [SpecialOrdersService],
})
export class SpecialOrdersModule {}
