import { Injectable } from '@nestjs/common';
import { AppConfig, loadAppConfig } from './app-config';

@Injectable()
export class AppConfigService {
  private readonly config: AppConfig;

  constructor() {
    this.config = loadAppConfig(process.env);
  }

  get all(): AppConfig {
    return this.config;
  }

  get port(): number {
    return this.config.port;
  }

  get useInMemoryDb(): boolean {
    return this.config.useInMemoryDb;
  }

  get databaseUrl(): string {
    return this.config.databaseUrl;
  }

  get jobicoFeedUrl(): string {
    return this.config.jobicoFeedUrl;
  }

  get jobicoFeedTimeoutMs(): number {
    return this.config.jobicoFeedTimeoutMs;
  }

  get importIntervalMs(): number {
    return this.config.importIntervalMs;
  }

  get enableScheduler(): boolean {
    return this.config.enableScheduler;
  }
}
