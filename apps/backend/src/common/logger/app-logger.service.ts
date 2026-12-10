import { Inject, Injectable, LoggerService } from '@nestjs/common';
import { ProcessContextService } from '../context/process-context.service';

export type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  businessProcessId: string;
  initiator: string;
  processName?: string;
  source?: string;
  component: string;
  message: string;
  meta?: Record<string, unknown>;
}

/**
 * Shared structured logger injected via NestJS DI.
 * Automatically enriches every log line with businessProcessId and initiator
 * from AsyncLocalStorage, and gracefully handles missing execution context.
 */
@Injectable()
export class AppLoggerService implements LoggerService {
  constructor(
    @Inject(ProcessContextService) private readonly processContext: ProcessContextService,
  ) {}

  log(message: string, component = 'App', meta?: Record<string, unknown>): void {
    this.write('INFO', component, message, meta);
  }

  info(component: string, message: string, meta?: Record<string, unknown>): void {
    this.write('INFO', component, message, meta);
  }

  warn(message: string, component = 'App', meta?: Record<string, unknown>): void {
    this.write('WARN', component, message, meta);
  }

  warnWithComponent(component: string, message: string, meta?: Record<string, unknown>): void {
    this.write('WARN', component, message, meta);
  }

  error(
    message: string,
    traceOrComponent?: string,
    componentOrMeta?: string | Record<string, unknown>,
    meta?: Record<string, unknown>,
  ): void {
    if (typeof componentOrMeta === 'string') {
      this.write('ERROR', componentOrMeta, message, {
        ...meta,
        ...(traceOrComponent ? { trace: traceOrComponent } : {}),
      });
      return;
    }

    this.write('ERROR', traceOrComponent || 'App', message, componentOrMeta ?? meta);
  }

  debug(message: string, component = 'App', meta?: Record<string, unknown>): void {
    this.write('DEBUG', component, message, meta);
  }

  formatEntry(
    level: LogLevel,
    component: string,
    message: string,
    meta?: Record<string, unknown>,
  ): LogEntry {
    const ctx = this.processContext.getContext();
    return {
      timestamp: new Date().toISOString(),
      level,
      businessProcessId: ctx?.businessProcessId ?? 'no-context',
      initiator: ctx?.initiator ?? 'system',
      ...(ctx?.processName ? { processName: ctx.processName } : {}),
      ...(ctx?.source ? { source: ctx.source } : {}),
      component,
      message,
      ...(meta && Object.keys(meta).length > 0 ? { meta } : {}),
    };
  }

  private write(
    level: LogLevel,
    component: string,
    message: string,
    meta?: Record<string, unknown>,
  ): void {
    const entry = this.formatEntry(level, component, message, meta);
    const line = JSON.stringify(entry);
    if (level === 'ERROR') {
      console.error(line);
    } else if (level === 'WARN') {
      console.warn(line);
    } else {
      console.log(line);
    }
  }
}
