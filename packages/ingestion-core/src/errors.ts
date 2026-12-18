export class IngestionDomainError extends Error {
  constructor(
    message: string,
    public readonly code: string,
  ) {
    super(message);
    this.name = 'IngestionDomainError';
  }
}

export class FeedParseDomainError extends IngestionDomainError {
  constructor(message: string) {
    super(message, 'FEED_PARSE_ERROR');
    this.name = 'FeedParseDomainError';
  }
}

export class ValidationDomainError extends IngestionDomainError {
  constructor(message: string) {
    super(message, 'VALIDATION_ERROR');
    this.name = 'ValidationDomainError';
  }
}
