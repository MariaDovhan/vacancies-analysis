import { Injectable, PipeTransform } from '@nestjs/common';
import { ValidationAppError } from '../errors/app.errors';

/**
 * Rejects unexpected/unknown query parameters on endpoints that accept no query params.
 */
@Injectable()
export class EmptyQueryPipe implements PipeTransform<unknown, Record<string, never>> {
  transform(value: unknown): Record<string, never> {
    if (value && typeof value === 'object' && Object.keys(value).length > 0) {
      throw new ValidationAppError(`Unexpected query parameters: ${Object.keys(value).join(', ')}`);
    }
    return {};
  }
}
