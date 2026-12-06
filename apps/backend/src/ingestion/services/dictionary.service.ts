import { Inject, Injectable } from '@nestjs/common';
import { ValidationAppError } from '../../common/errors/app.errors';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import {
  INGESTION_REPOSITORY,
  IngestionRepository,
  SourceRecord,
} from '../repositories/ingestion.repository.interface';

export interface DictionaryLookup {
  professionsByName: Map<string, number>;
  experiencesByName: Map<string, number>;
  currenciesByCode: Map<string, number>;
  employmentTypesByCode: Map<string, number>;
  locationFormatsByCode: Map<string, number>;
  requirementAliases: Array<{ requirementId: number; alias: string }>;
}

@Injectable()
export class DictionaryService {
  constructor(
    @Inject(INGESTION_REPOSITORY) private readonly repository: IngestionRepository,
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
  ) {}

  async resolveSource(sourceName: string): Promise<SourceRecord> {
    const source = await this.repository.findSourceByName(sourceName);
    if (!source) {
      throw new ValidationAppError(`Unknown vacancy source "${sourceName}".`);
    }
    return source;
  }

  async getLookup(): Promise<DictionaryLookup> {
    const dictionaries = await this.repository.getDictionaries();
    this.logger.debug('Loaded ingestion dictionary lookup', 'DictionaryService', {
      professions: dictionaries.professions.length,
      experiences: dictionaries.experiences.length,
      requirements: dictionaries.requirements.length,
    });

    return {
      professionsByName: new Map(dictionaries.professions.map((p) => [p.name, p.id])),
      experiencesByName: new Map(dictionaries.experiences.map((e) => [e.name, e.id])),
      currenciesByCode: new Map(dictionaries.currencies.map((c) => [c.code.toUpperCase(), c.id])),
      employmentTypesByCode: new Map(
        dictionaries.employmentTypes.map((e) => [e.code.toLowerCase(), e.id]),
      ),
      locationFormatsByCode: new Map(
        dictionaries.locationFormats.map((l) => [l.code.toLowerCase(), l.id]),
      ),
      requirementAliases: dictionaries.requirementAliases.map((a) => ({
        requirementId: a.requirementId,
        alias: a.alias.toLowerCase(),
      })),
    };
  }
}
