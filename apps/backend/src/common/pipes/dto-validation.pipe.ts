import { Injectable, PipeTransform, Type } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ValidationAppError } from '../errors/app.errors';

/**
 * Validates and transforms input payloads against an explicit DTO class without
 * relying on TypeScript design:paramtypes metadata.
 */
@Injectable()
export class DtoValidationPipe<T extends object> implements PipeTransform<unknown, Promise<T>> {
  constructor(private readonly dtoClass: Type<T>) {}

  async transform(value: unknown): Promise<T> {
    const rawObject = value && typeof value === 'object' ? value : {};
    const instance = plainToInstance(this.dtoClass, rawObject);
    const errors = await validate(instance, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    if (errors.length > 0) {
      const messages = errors.flatMap((err) =>
        err.constraints ? Object.values(err.constraints) : [`Invalid property "${err.property}"`],
      );
      throw new ValidationAppError('Request validation failed.', messages);
    }

    return instance;
  }
}
