import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  ProcessContext,
  ProcessInitiator,
  StartProcessContextOptions,
} from './process-context.types';

/**
 * Provides AsyncLocalStorage-backed execution context for tracking business processes
 * across HTTP requests, scheduled jobs, manual imports, and DB lifecycle events.
 */
@Injectable()
export class ProcessContextService {
  private readonly storage = new AsyncLocalStorage<ProcessContext>();

  run<T>(options: StartProcessContextOptions, callback: () => T): T {
    const context: ProcessContext = {
      businessProcessId: options.businessProcessId?.trim() || randomUUID(),
      initiator: options.initiator,
      processName: options.processName,
      source: options.source,
    };
    return this.storage.run(context, callback);
  }

  getContext(): ProcessContext | undefined {
    return this.storage.getStore();
  }

  getBusinessProcessId(): string | undefined {
    return this.storage.getStore()?.businessProcessId;
  }

  getInitiator(): ProcessInitiator | undefined {
    return this.storage.getStore()?.initiator;
  }
}
