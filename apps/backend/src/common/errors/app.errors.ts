import { HttpStatus } from '@nestjs/common';

export abstract class AppError extends Error {
  abstract readonly statusCode: number;
  abstract readonly errorCode: string;
  readonly details?: unknown;

  constructor(message: string, details?: unknown) {
    super(message);
    this.name = new.target.name;
    this.details = details;
  }
}

export class ValidationAppError extends AppError {
  readonly statusCode = HttpStatus.BAD_REQUEST;
  readonly errorCode = 'VALIDATION_ERROR';
}

export class NotFoundAppError extends AppError {
  readonly statusCode = HttpStatus.NOT_FOUND;
  readonly errorCode = 'NOT_FOUND';
}

export class SourceUnavailableError extends AppError {
  readonly statusCode = HttpStatus.SERVICE_UNAVAILABLE;
  readonly errorCode = 'SOURCE_UNAVAILABLE';
}

export class InvalidFeedXmlError extends AppError {
  readonly statusCode = HttpStatus.BAD_GATEWAY;
  readonly errorCode = 'INVALID_FEED_XML';
}

export class DatabaseUnavailableError extends AppError {
  readonly statusCode = HttpStatus.SERVICE_UNAVAILABLE;
  readonly errorCode = 'DATABASE_UNAVAILABLE';
}
