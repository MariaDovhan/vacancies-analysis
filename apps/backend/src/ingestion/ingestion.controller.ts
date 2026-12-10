import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Query } from '@nestjs/common';
import { AppLoggerService } from '../common/logger/app-logger.service';
import { DtoValidationPipe } from '../common/pipes/dto-validation.pipe';
import { TriggerImportDto } from './dto/trigger-import.dto';
import { ImportSummary, IngestionService } from './services/ingestion.service';

@Controller('api/ingestion')
export class IngestionController {
  constructor(
    @Inject(IngestionService) private readonly ingestionService: IngestionService,
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
  ) {}

  @Post('import')
  @HttpCode(HttpStatus.OK)
  async triggerImport(
    @Query(new DtoValidationPipe(TriggerImportDto)) query: TriggerImportDto,
    @Body(new DtoValidationPipe(TriggerImportDto)) body: TriggerImportDto,
  ): Promise<ImportSummary> {
    const source = body?.source ?? query?.source ?? 'jobico';
    this.logger.info('IngestionController', 'Received manual import request', { source });
    return this.ingestionService.importFromSource(source);
  }
}
