import { Controller, Get, Inject, Query } from '@nestjs/common';
import { AppLoggerService } from '../common/logger/app-logger.service';
import { EmptyQueryPipe } from '../common/pipes/empty-query.pipe';
import { AnalyticsService, AnalyticsSummaryResponse } from './analytics.service';

@Controller('api/analytics')
export class AnalyticsController {
  constructor(
    @Inject(AnalyticsService) private readonly analyticsService: AnalyticsService,
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
  ) {}

  @Get()
  async getLatestAnalytics(
    @Query(EmptyQueryPipe) _query: Record<string, never>,
  ): Promise<AnalyticsSummaryResponse> {
    this.logger.info('AnalyticsController', 'GET /api/analytics');
    return this.analyticsService.getLatestAnalytics();
  }
}
