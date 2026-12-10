import { Global, Module } from '@nestjs/common';
import { AppConfigService } from './config/app-config.service';
import { ProcessContextMiddleware } from './context/process-context.middleware';
import { ProcessContextService } from './context/process-context.service';
import { DomainEventBusService } from './events/domain-event-bus.service';
import { GlobalExceptionFilter } from './filters/global-exception.filter';
import { AppLoggerService } from './logger/app-logger.service';
import { EmptyQueryPipe } from './pipes/empty-query.pipe';
import { PositiveIntPipe } from './pipes/positive-int.pipe';

@Global()
@Module({
  providers: [
    AppConfigService,
    ProcessContextService,
    ProcessContextMiddleware,
    DomainEventBusService,
    AppLoggerService,
    GlobalExceptionFilter,
    PositiveIntPipe,
    EmptyQueryPipe,
  ],
  exports: [
    AppConfigService,
    ProcessContextService,
    ProcessContextMiddleware,
    DomainEventBusService,
    AppLoggerService,
    GlobalExceptionFilter,
    PositiveIntPipe,
    EmptyQueryPipe,
  ],
})
export class CommonModule {}
