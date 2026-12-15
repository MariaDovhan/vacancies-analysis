import { describe, expect, it, vi } from 'vitest';
import { IngestionOrchestrator } from './ingestion-orchestrator';

describe('IngestionOrchestrator', () => {
  it('orchestrates feed fetch, normalization, and persistence via DI ports', async () => {
    const feedFetcher = {
      fetchAndParseFeed: vi.fn().mockResolvedValue([{ title: 'Node.js Dev' }, { title: 'Bad' }]),
    };
    const repository = {
      resolveSource: vi.fn().mockResolvedValue({
        id: 1,
        name: 'jobico',
        feedUrl: 'https://jobico.io/api/feeds/jobs.xml',
      }),
      normalizeAndPersist: vi.fn().mockResolvedValue({
        validCount: 1,
        skippedInvalid: 1,
        createdCount: 1,
        updatedCount: 0,
      }),
    };
    const logger = {
      info: vi.fn(),
    };

    const orchestrator = new IngestionOrchestrator({ feedFetcher, repository, logger });
    const summary = await orchestrator.runImport('jobico', 'bp-123');

    expect(repository.resolveSource).toHaveBeenCalledWith('jobico');
    expect(feedFetcher.fetchAndParseFeed).toHaveBeenCalledWith(
      'https://jobico.io/api/feeds/jobs.xml',
    );
    expect(repository.normalizeAndPersist).toHaveBeenCalledWith(1, [
      { title: 'Node.js Dev' },
      { title: 'Bad' },
    ]);
    expect(summary.businessProcessId).toBe('bp-123');
    expect(summary.totalFetched).toBe(2);
    expect(summary.validCount).toBe(1);
    expect(summary.createdCount).toBe(1);
    expect(summary.skippedInvalid).toBe(1);
  });
});
