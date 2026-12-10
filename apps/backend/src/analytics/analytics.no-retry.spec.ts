import { describe, expect, it, vi } from 'vitest';
import { ProcessContextService } from '../common/context/process-context.service';
import { AppLoggerService } from '../common/logger/app-logger.service';
import { AnalyticsService } from './analytics.service';
import { AnalyticsRepository } from './repositories/analytics.repository.interface';

describe('AnalyticsService does not auto-retry on failure', () => {
  const logger = new AppLoggerService(new ProcessContextService());

  it('AnalyticsService.recalculateAnalytics fails immediately without retrying', async () => {
    const mockRepo = {
      getActiveVacanciesForAnalytics: vi.fn().mockRejectedValue(new Error('Pool exhausted')),
    } as unknown as AnalyticsRepository;

    const service = new AnalyticsService(mockRepo, logger);

    await expect(service.recalculateAnalytics()).rejects.toThrow('Pool exhausted');
    expect(mockRepo.getActiveVacanciesForAnalytics).toHaveBeenCalledTimes(1);
  });
});
