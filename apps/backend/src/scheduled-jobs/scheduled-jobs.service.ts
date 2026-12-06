import { Inject, Injectable, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { AnalyticsService } from '../analytics/analytics.service';
import { AppConfigService } from '../common/config/app-config.service';
import { ProcessContextService } from '../common/context/process-context.service';
import { DomainEventBusService } from '../common/events/domain-event-bus.service';
import { AppLoggerService } from '../common/logger/app-logger.service';
import { ImportSummary, IngestionService } from '../ingestion/services/ingestion.service';
import { MarketService, RecalculateProfilesResult } from '../market/market.service';

export interface DailyJobExecutionResult {
  businessProcessId: string;
  importSummary: ImportSummary;
  profilesResult: RecalculateProfilesResult;
  analyticsSnapshotId: number;
}

@Injectable()
export class ScheduledJobsService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private isRunning = false;

  constructor(
    @Inject(IngestionService) private readonly ingestionService: IngestionService,
    @Inject(MarketService) private readonly marketService: MarketService,
    @Inject(AnalyticsService) private readonly analyticsService: AnalyticsService,
    @Inject(AppConfigService) private readonly config: AppConfigService,
    @Inject(ProcessContextService) private readonly processContext: ProcessContextService,
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
    @Optional() @Inject(DomainEventBusService) private readonly eventBus?: DomainEventBusService,
  ) {}

  onModuleInit(): void {
    if (this.eventBus) {
      this.eventBus.onIngestionCompleted(async ({ source, createdCount, updatedCount }) => {
        this.logger.info(
          'ScheduledJobsService',
          'Ingestion completed, recalculating market profiles and analytics',
          { source, createdCount, updatedCount },
        );
        await this.marketService.recalculateProfiles();
        await this.analyticsService.recalculateAnalytics();
      });
    }

    if (!this.config.enableScheduler) {
      this.logger.info('ScheduledJobsService', 'Background daily scheduler is disabled');
      return;
    }

    this.timer = setInterval(() => {
      void this.runDailyJob().catch((error) => {
        this.logger.error(
          `Scheduled daily job failed: ${error instanceof Error ? error.message : String(error)}`,
          error instanceof Error ? error.stack : undefined,
          'ScheduledJobsService',
        );
      });
    }, this.config.importIntervalMs);
    this.timer.unref();

    this.logger.info('ScheduledJobsService', 'Scheduled daily job registered', {
      intervalMs: this.config.importIntervalMs,
    });
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.logger.info('ScheduledJobsService', 'Cleared scheduled daily job timer');
    }
  }

  async runDailyJob(): Promise<DailyJobExecutionResult> {
    return this.processContext.run(
      { initiator: 'system', processName: 'scheduled-daily-job', source: 'jobico' },
      async () => {
        if (this.isRunning) {
          throw new Error('Daily job is already running.');
        }

        this.isRunning = true;
        const businessProcessId = this.processContext.getBusinessProcessId() ?? 'no-context';
        try {
          this.logger.info('ScheduledJobsService', 'Starting scheduled daily job pipeline');
          const importSummary = await this.ingestionService.importFromSource('jobico', {
            emitCompletionEvent: false,
          });
          const profilesResult = await this.marketService.recalculateProfiles();
          const analyticsSnapshot = await this.analyticsService.recalculateAnalytics();

          this.logger.info('ScheduledJobsService', 'Completed scheduled daily job pipeline', {
            createdCount: importSummary.createdCount,
            updatedCount: importSummary.updatedCount,
            profilesCreated: profilesResult.profilesCreated,
            analyticsSnapshotId: analyticsSnapshot.id,
          });

          return {
            businessProcessId,
            importSummary,
            profilesResult,
            analyticsSnapshotId: analyticsSnapshot.id,
          };
        } finally {
          this.isRunning = false;
        }
      },
    );
  }
}
