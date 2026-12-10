import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Inject,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ProcessContextService } from '../context/process-context.service';
import { AppError } from '../errors/app.errors';
import { AppLoggerService } from '../logger/app-logger.service';

export interface UnifiedErrorResponse {
  statusCode: number;
  errorCode: string;
  message: string;
  details?: unknown;
  businessProcessId: string;
  timestamp: string;
  path: string;
}

const DB_ERROR_CODES = new Set([
  'P1000',
  'P1001',
  'P1002',
  'P1003',
  'P1008',
  'P1017',
  'P2024',
  'ECONNREFUSED',
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EHOSTUNREACH',
  'EAI_AGAIN',
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '08007',
  '53000',
  '53100',
  '53200',
  '53300',
  '53400',
  '57P01',
  '57P02',
  '57P03',
]);

const DB_ERROR_MESSAGE_PATTERNS = [
  "can't reach database server",
  'connection terminated',
  'connection closed',
  'connection lost',
  'server closed the connection unexpectedly',
  'econnrefused',
  'econnreset',
  'pool is closed',
  'cannot use a pool after calling end',
  'timeout exceeded when trying to connect',
  'timed out fetching a new connection from the connection pool',
  'too many clients',
  'remaining connection slots are reserved',
  'database connection failed',
];

function isDatabaseConnectivityError(exception: unknown, depth = 0): boolean {
  if (!exception || typeof exception !== 'object' || depth > 3) {
    return false;
  }

  const record = exception as {
    code?: unknown;
    name?: unknown;
    message?: unknown;
    cause?: unknown;
    driverAdapterError?: unknown;
  };
  if (typeof record.code === 'string' && DB_ERROR_CODES.has(record.code)) {
    return true;
  }
  if (
    typeof record.name === 'string' &&
    (record.name === 'PrismaClientInitializationError' ||
      record.name === 'PrismaClientRustPanicError')
  ) {
    return true;
  }
  if (typeof record.message === 'string') {
    const lower = record.message.toLowerCase();
    if (DB_ERROR_MESSAGE_PATTERNS.some((pattern) => lower.includes(pattern))) {
      return true;
    }
  }
  if (record.cause && isDatabaseConnectivityError(record.cause, depth + 1)) {
    return true;
  }
  if (
    record.driverAdapterError &&
    isDatabaseConnectivityError(record.driverAdapterError, depth + 1)
  ) {
    return true;
  }
  return false;
}

/**
 * Single centralized NestJS ExceptionFilter mapping domain, validation,
 * database connectivity, and unexpected errors into a unified HTTP response.
 */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  constructor(
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
    @Inject(ProcessContextService) private readonly processContext: ProcessContextService,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const mapped = this.mapException(exception);
    const businessProcessId = this.processContext.getBusinessProcessId() ?? 'no-context';

    const body: UnifiedErrorResponse = {
      statusCode: mapped.statusCode,
      errorCode: mapped.errorCode,
      message: mapped.message,
      ...(mapped.details !== undefined ? { details: mapped.details } : {}),
      businessProcessId,
      timestamp: new Date().toISOString(),
      path: request?.originalUrl || request?.url || '',
    };

    const stack = exception instanceof Error ? exception.stack : undefined;
    this.logger.error(
      `HTTP ${mapped.statusCode} ${mapped.errorCode}: ${mapped.message}`,
      stack,
      'GlobalExceptionFilter',
      {
        path: body.path,
        statusCode: mapped.statusCode,
        errorCode: mapped.errorCode,
      },
    );

    response.status(mapped.statusCode).json(body);
  }

  private mapException(exception: unknown): {
    statusCode: number;
    errorCode: string;
    message: string;
    details?: unknown;
  } {
    if (exception instanceof AppError) {
      return {
        statusCode: exception.statusCode,
        errorCode: exception.errorCode,
        message: exception.message,
        details: exception.details,
      };
    }

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const rawResponse = exception.getResponse();
      if (typeof rawResponse === 'string') {
        return {
          statusCode,
          errorCode: this.httpStatusToCode(statusCode),
          message: rawResponse,
        };
      }
      const resObj = rawResponse as { message?: string | string[]; error?: string };
      const message = Array.isArray(resObj.message)
        ? resObj.message.join('; ')
        : (resObj.message ?? exception.message);
      const details = Array.isArray(resObj.message) ? resObj.message : undefined;
      return {
        statusCode,
        errorCode: this.httpStatusToCode(statusCode),
        message,
        details,
      };
    }

    if (isDatabaseConnectivityError(exception)) {
      return {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        errorCode: 'DATABASE_UNAVAILABLE',
        message: 'PostgreSQL database or connection pool is currently unavailable.',
      };
    }

    const fallbackMessage =
      exception instanceof Error ? exception.message : 'An unexpected internal error occurred.';

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      errorCode: 'INTERNAL_SERVER_ERROR',
      message: fallbackMessage,
    };
  }

  private httpStatusToCode(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return 'VALIDATION_ERROR';
      case HttpStatus.NOT_FOUND:
        return 'NOT_FOUND';
      case HttpStatus.SERVICE_UNAVAILABLE:
        return 'SERVICE_UNAVAILABLE';
      case HttpStatus.BAD_GATEWAY:
        return 'BAD_GATEWAY';
      default:
        return `HTTP_${status}`;
    }
  }
}
