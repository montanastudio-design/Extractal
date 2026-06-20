import { Module } from '@nestjs/common';
import { PosSessionsRepository } from './pos-sessions.repository';

@Module({
  providers: [PosSessionsRepository],
  exports: [PosSessionsRepository],
})
export class PosSessionsModule {}
