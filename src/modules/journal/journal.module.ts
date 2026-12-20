import { Module } from '@nestjs/common';
import { DatesModule } from '../dates/dates.module';
import { JournalController } from './journal.controller';
import { JournalService } from './journal.service';

@Module({
  imports: [DatesModule],
  controllers: [JournalController],
  providers: [JournalService],
})
export class JournalModule {}
