import { Injectable } from '@nestjs/common';

export type IngestionCompletedHandler = (payload: {
  source: string;
  createdCount: number;
  updatedCount: number;
}) => Promise<void>;

/**
 * Lightweight in-process event bus allowing ScheduledJobs to react to manual
 * ingestion completion without coupling IngestionModule to Market or Analytics.
 */
@Injectable()
export class DomainEventBusService {
  private readonly ingestionCompletedHandlers: IngestionCompletedHandler[] = [];

  onIngestionCompleted(handler: IngestionCompletedHandler): void {
    this.ingestionCompletedHandlers.push(handler);
  }

  async emitIngestionCompleted(payload: {
    source: string;
    createdCount: number;
    updatedCount: number;
  }): Promise<void> {
    for (const handler of this.ingestionCompletedHandlers) {
      await handler(payload);
    }
  }
}
