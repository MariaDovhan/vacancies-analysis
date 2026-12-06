import { describe, expect, it, vi } from 'vitest';
import { ProcessContextService } from '../common/context/process-context.service';
import { AppLoggerService } from '../common/logger/app-logger.service';
import { MarketService } from './market.service';
import { MarketRepository } from './repositories/market.repository.interface';

describe('MarketService does not auto-retry on failure', () => {
  const logger = new AppLoggerService(new ProcessContextService());

  it('MarketService.recalculateProfiles fails immediately without retrying', async () => {
    const mockRepo = {
      getActiveVacanciesWithRequirements: vi.fn().mockRejectedValue(new Error('DB failure')),
    } as unknown as MarketRepository;

    const service = new MarketService(mockRepo, logger);

    await expect(service.recalculateProfiles()).rejects.toThrow('DB failure');
    expect(mockRepo.getActiveVacanciesWithRequirements).toHaveBeenCalledTimes(1);
  });
});
