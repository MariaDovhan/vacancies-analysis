import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module';
import { IngestionModule } from '../ingestion/ingestion.module';
import { MarketModule } from '../market/market.module';
import { ScheduledJobsService } from './scheduled-jobs.service';

@Module({
  imports: [IngestionModule, MarketModule, AnalyticsModule],
  providers: [ScheduledJobsService],
  exports: [ScheduledJobsService],
})
export class ScheduledJobsModule {}
