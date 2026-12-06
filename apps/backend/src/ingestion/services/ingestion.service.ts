import { Inject, Injectable, Optional } from '@nestjs/common';
import { AppConfigService } from '../../common/config/app-config.service';
import { ProcessContextService } from '../../common/context/process-context.service';
import { DomainEventBusService } from '../../common/events/domain-event-bus.service';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { JobicoAdapter } from '../adapters/jobico.adapter';
import {
  INGESTION_REPOSITORY,
  IngestionRepository,
} from '../repositories/ingestion.repository.interface';
import { DictionaryService } from './dictionary.service';
import { NormalizationService } from './normalization.service';

export interface ImportSummary {
  businessProcessId: string;
  source: string;
  totalFetched: number;
  validCount: number;
  createdCount: number;
  updatedCount: number;
  skippedInvalid: number;
  importedAt: Date;
}

@Injectable()
export class IngestionService {
  constructor(
    @Inject(JobicoAdapter) private readonly jobicoAdapter: JobicoAdapter,
    @Inject(DictionaryService) private readonly dictionaryService: DictionaryService,
    @Inject(NormalizationService) private readonly normalizationService: NormalizationService,
    @Inject(INGESTION_REPOSITORY) private readonly repository: IngestionRepository,
    @Inject(AppConfigService) private readonly config: AppConfigService,
    @Inject(ProcessContextService) private readonly processContext: ProcessContextService,
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
    @Optional() @Inject(DomainEventBusService) private readonly eventBus?: DomainEventBusService,
  ) {}

  async importFromSource(
    sourceName = 'jobico',
    options: { emitCompletionEvent?: boolean } = { emitCompletionEvent: true },
  ): Promise<ImportSummary> {
    const existingCtx = this.processContext.getContext();
    const execute = async (): Promise<ImportSummary> => {
      const bpId = this.processContext.getBusinessProcessId() ?? 'no-context';
      this.logger.info('IngestionService', 'Starting vacancy import process', {
        source: sourceName,
      });

      const source = await this.dictionaryService.resolveSource(sourceName);
      const feedUrl =
        source.name.toLowerCase() === 'jobico' ? this.config.jobicoFeedUrl : source.feedUrl;

      // Fetching, XML parsing, and normalization are performed outside DB transaction
      const rawItems = await this.jobicoAdapter.fetchAndParseFeed(feedUrl);
      const lookup = await this.dictionaryService.getLookup();
      const normalized = this.normalizationService.normalizeBatch(rawItems, lookup);

      // Two-phase persistence and linking occur inside repository transaction
      const persisted = await this.repository.persistImportBatch(
        source.id,
        normalized.validVacancies,
      );

      const summary: ImportSummary = {
        businessProcessId: bpId,
        source: source.name,
        totalFetched: normalized.totalParsed,
        validCount: normalized.validVacancies.length,
        createdCount: persisted.createdCount,
        updatedCount: persisted.updatedCount,
        skippedInvalid: normalized.skippedInvalid,
        importedAt: persisted.batchCreatedAt,
      };

      this.logger.info('IngestionService', 'Completed vacancy import process', {
        ...summary,
        importedAt: summary.importedAt.toISOString(),
      });

      if (options.emitCompletionEvent !== false && this.eventBus) {
        await this.eventBus.emitIngestionCompleted({
          source: source.name,
          createdCount: persisted.createdCount,
          updatedCount: persisted.updatedCount,
        });
      }

      return summary;
    };

    if (!existingCtx) {
      return this.processContext.run(
        { initiator: 'user', processName: 'manual-import', source: sourceName },
        execute,
      );
    }

    if (!existingCtx.source) {
      return this.processContext.run(
        {
          businessProcessId: existingCtx.businessProcessId,
          initiator: existingCtx.initiator,
          processName: existingCtx.processName ?? 'manual-import',
          source: sourceName,
        },
        execute,
      );
    }

    return execute();
  }
}
