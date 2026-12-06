import { describe, expect, it } from 'vitest';
import { AppLoggerService } from '../logger/app-logger.service';
import { ProcessContextService } from './process-context.service';

describe('ProcessContextService and AppLoggerService', () => {
  it('propagates distinct businessProcessId across concurrent async operations', async () => {
    const contextService = new ProcessContextService();
    const logger = new AppLoggerService(contextService);

    const [entryA, entryB] = await Promise.all([
      contextService.run(
        { initiator: 'user', processName: 'req-a', businessProcessId: 'bp-a' },
        async () => {
          await new Promise((r) => setTimeout(r, 15));
          return logger.formatEntry('INFO', 'TestComp', 'msg A');
        },
      ),
      contextService.run(
        { initiator: 'system', processName: 'job-b', businessProcessId: 'bp-b', source: 'jobico' },
        async () => {
          await new Promise((r) => setTimeout(r, 5));
          return logger.formatEntry('WARN', 'TestComp', 'msg B');
        },
      ),
    ]);

    expect(entryA.businessProcessId).toBe('bp-a');
    expect(entryA.initiator).toBe('user');
    expect(entryA.processName).toBe('req-a');

    expect(entryB.businessProcessId).toBe('bp-b');
    expect(entryB.initiator).toBe('system');
    expect(entryB.source).toBe('jobico');
  });

  it('handles missing AsyncLocalStorage context gracefully', () => {
    const contextService = new ProcessContextService();
    const logger = new AppLoggerService(contextService);

    const entry = logger.formatEntry('INFO', 'Bootstrap', 'no active context');
    expect(entry.businessProcessId).toBe('no-context');
    expect(entry.initiator).toBe('system');
  });
});
