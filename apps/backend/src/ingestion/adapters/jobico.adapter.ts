import { Inject, Injectable, Optional } from '@nestjs/common';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { InvalidFeedXmlError, SourceUnavailableError } from '../../common/errors/app.errors';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { RawJobFeedItem } from './raw-job-feed.types';

export const JOBICO_RETRY_DELAYS_MS = Symbol('JOBICO_RETRY_DELAYS_MS');
export const JOBICO_FETCH_FN = Symbol('JOBICO_FETCH_FN');
export const JOBICO_TIMEOUT_MS = Symbol('JOBICO_TIMEOUT_MS');

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

const DEFAULT_RETRY_DELAYS_MS = [1000, 2000, 4000, 10000];
const DEFAULT_TIMEOUT_MS = 10000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function asOptionalString(value: unknown): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return undefined;
}

@Injectable()
export class JobicoAdapter {
  private readonly retryDelaysMs: number[];
  private readonly fetchFn: FetchFn;
  private readonly timeoutMs: number;
  private readonly xmlParser: XMLParser;

  constructor(
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
    @Optional() @Inject(JOBICO_RETRY_DELAYS_MS) retryDelaysMs?: number[],
    @Optional() @Inject(JOBICO_FETCH_FN) fetchFn?: FetchFn,
    @Optional() @Inject(JOBICO_TIMEOUT_MS) timeoutMs?: number,
  ) {
    this.retryDelaysMs = retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
    this.fetchFn = fetchFn ?? ((url, init) => fetch(url, init));
    this.timeoutMs = timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.xmlParser = new XMLParser({
      ignoreAttributes: false,
      trimValues: true,
      parseTagValue: false,
      isArray: (tagName) => tagName === 'job',
    });
  }

  async fetchRawFeed(feedUrl: string): Promise<string> {
    return this.fetchWithRetry(feedUrl);
  }

  async fetchAndParseFeed(feedUrl: string): Promise<RawJobFeedItem[]> {
    const xml = await this.fetchWithRetry(feedUrl);
    return this.parseXml(xml);
  }

  parseXml(xml: string): RawJobFeedItem[] {
    if (!xml || xml.trim().length === 0) {
      throw new InvalidFeedXmlError('Jobico feed XML payload is empty.');
    }

    const validation = XMLValidator.validate(xml);
    if (validation !== true) {
      throw new InvalidFeedXmlError(
        `Invalid Jobico XML feed: ${validation.err.msg} (line ${validation.err.line})`,
      );
    }

    let parsed: unknown;
    try {
      parsed = this.xmlParser.parse(xml);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new InvalidFeedXmlError(`Failed to parse Jobico XML feed: ${message}`);
    }

    if (!parsed || typeof parsed !== 'object' || !('source' in parsed)) {
      throw new InvalidFeedXmlError('Jobico XML feed is missing required <source> root element.');
    }

    const sourceNode = (parsed as { source?: unknown }).source;
    if (!sourceNode || typeof sourceNode !== 'object') {
      throw new InvalidFeedXmlError('Jobico XML <source> root element is malformed.');
    }

    const jobsRaw = (sourceNode as { job?: unknown }).job;
    if (!jobsRaw) {
      return [];
    }

    const jobArray = Array.isArray(jobsRaw) ? jobsRaw : [jobsRaw];
    return jobArray
      .filter((entry): entry is Record<string, unknown> =>
        Boolean(entry && typeof entry === 'object'),
      )
      .map((entry) => ({
        externalId: asOptionalString(entry.id) ?? '',
        sourceUrl: asOptionalString(entry.link) ?? '',
        title: asOptionalString(entry.title) ?? '',
        company: asOptionalString(entry.company) ?? '',
        employmentType: asOptionalString(entry.employmenttype),
        locationFormat: asOptionalString(entry.locationtype),
        country: asOptionalString(entry.country),
        city: asOptionalString(entry.city),
        publishedAt: asOptionalString(entry.date),
        salary: asOptionalString(entry.salary),
        description: asOptionalString(entry.description),
      }));
  }

  private async fetchTextWithTimeout(feedUrl: string): Promise<string> {
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;

    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error(`Request timed out after ${this.timeoutMs}ms`));
      }, this.timeoutMs);
    });

    const fetchAndRead = async (): Promise<string> => {
      const response = await this.fetchFn(feedUrl, {
        headers: { Accept: 'application/xml, text/xml, */*' },
        signal: controller.signal,
      });

      if (response.ok) {
        return response.text();
      }

      const isRetryableStatus = response.status >= 500 || response.status === 429;
      const statusText = `HTTP ${response.status} ${response.statusText}`;
      if (!isRetryableStatus) {
        throw new SourceUnavailableError(`Jobico feed returned non-retryable status ${statusText}`);
      }
      throw new Error(statusText);
    };

    const op = fetchAndRead();
    // Prevent unhandled rejection if the underlying fetch/body stream aborts after timeoutPromise settles first
    op.catch(() => {});

    try {
      return await Promise.race([op, timeoutPromise]);
    } catch (error) {
      if (error instanceof SourceUnavailableError) {
        throw error;
      }
      if (
        controller.signal.aborted &&
        !(error instanceof Error && error.message.includes('timed out'))
      ) {
        throw new Error(`Request timed out after ${this.timeoutMs}ms`, { cause: error });
      }
      throw error;
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  private async fetchWithRetry(feedUrl: string): Promise<string> {
    const maxAttempts = this.retryDelaysMs.length + 1;
    let lastError: string = 'Unknown fetch failure';

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        this.logger.info('JobicoAdapter', 'Fetching Jobico XML feed', {
          feedUrl,
          attempt,
          maxAttempts,
          timeoutMs: this.timeoutMs,
        });

        const text = await this.fetchTextWithTimeout(feedUrl);
        this.logger.info('JobicoAdapter', 'Fetched Jobico XML feed successfully', {
          feedUrl,
          bytes: text.length,
        });
        return text;
      } catch (error) {
        if (error instanceof SourceUnavailableError) {
          throw error;
        }
        lastError = error instanceof Error ? error.message : String(error);
      }

      if (attempt <= this.retryDelaysMs.length) {
        const delayMs = this.retryDelaysMs[attempt - 1];
        this.logger.warnWithComponent('JobicoAdapter', 'Jobico feed unavailable, retrying', {
          feedUrl,
          attempt,
          delayMs,
          reason: lastError,
        });
        await sleep(delayMs);
      }
    }

    throw new SourceUnavailableError(
      `Jobico feed unavailable after ${maxAttempts} attempts: ${lastError}`,
    );
  }
}
