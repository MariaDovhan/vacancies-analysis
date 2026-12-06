import { MiddlewareConsumer, Module, NestModule, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { AnalyticsModule } from './analytics/analytics.module';
import { AppController } from './app.controller';
import { CommonModule } from './common/common.module';
import { ProcessContextMiddleware } from './common/context/process-context.middleware';
import { ValidationAppError } from './common/errors/app.errors';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { IngestionModule } from './ingestion/ingestion.module';
import { MarketModule } from './market/market.module';
import { PrismaModule } from './prisma/prisma.module';
import { ScheduledJobsModule } from './scheduled-jobs/scheduled-jobs.module';

@Module({
  imports: [
    CommonModule,
    PrismaModule,
    MarketModule,
    AnalyticsModule,
    IngestionModule,
    ScheduledJobsModule,
  ],
  controllers: [AppController],
  providers: [
    {
      provide: APP_FILTER,
      useExisting: GlobalExceptionFilter,
    },
    {
      provide: APP_PIPE,
      useFactory: () =>
        new ValidationPipe({
          transform: true,
          whitelist: true,
          forbidNonWhitelisted: true,
          exceptionFactory: (errors) => {
            const messages = errors.flatMap((err) =>
              err.constraints
                ? Object.values(err.constraints)
                : [`Invalid field "${err.property}"`],
            );
            return new ValidationAppError('Request validation failed.', messages);
          },
        }),
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(ProcessContextMiddleware).forRoutes('*');
  }
}
