import { ArgumentMetadata, Injectable, PipeTransform } from '@nestjs/common';
import { ValidationAppError } from '../errors/app.errors';

/**
 * Validates that route/query numeric ID parameters are positive integers (>= 1).
 * Handles both raw string params and numbers already transformed by global ValidationPipe.
 */
@Injectable()
export class PositiveIntPipe implements PipeTransform<unknown, number> {
  transform(value: unknown, metadata: ArgumentMetadata): number {
    const paramName = metadata.data ?? 'id';

    if (typeof value === 'number') {
      if (!Number.isSafeInteger(value) || value <= 0) {
        throw new ValidationAppError(`Parameter "${paramName}" must be a positive integer.`);
      }
      return value;
    }

    if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) {
      throw new ValidationAppError(`Parameter "${paramName}" must be a positive integer.`);
    }

    const parsed = Number(value.trim());
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      throw new ValidationAppError(`Parameter "${paramName}" must be a positive integer.`);
    }

    return parsed;
  }
}
