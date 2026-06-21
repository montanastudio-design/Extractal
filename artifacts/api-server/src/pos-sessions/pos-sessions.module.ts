import { Module } from '@nestjs/common';
import { PosSessionsRepository } from './pos-sessions.repository';
import { PosSessionsService } from './pos-sessions.service';
import { PosSessionsController } from './pos-sessions.controller';
import { CashRegistersRepository } from '../cash-registers/cash-registers.repository';
import { EventsModule } from '../events/events.module';

@Module({
  imports: [EventsModule],
  controllers: [PosSessionsController],
  providers: [PosSessionsRepository, PosSessionsService, CashRegistersRepository],
  exports: [PosSessionsRepository, PosSessionsService],
})
export class PosSessionsModule {}
