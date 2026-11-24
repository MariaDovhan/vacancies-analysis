import { Module } from '@nestjs/common';
import { IngestionModule } from '../ingestion/ingestion.module';
import { MarketModule } from '../market/market.module';
import { AnalyticsModule } from '../analytics/analytics.module';

@Module({
  imports: [IngestionModule, MarketModule, AnalyticsModule],
})
export class ScheduledJobsModule {}
