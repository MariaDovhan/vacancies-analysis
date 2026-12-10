import { Inject, Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { ProcessContextService } from './process-context.service';

@Injectable()
export class ProcessContextMiddleware implements NestMiddleware {
  constructor(
    @Inject(ProcessContextService) private readonly processContext: ProcessContextService,
  ) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const headerValue = req.header('x-business-process-id');
    const businessProcessId =
      headerValue && headerValue.trim().length > 0 ? headerValue.trim() : undefined;

    this.processContext.run(
      {
        initiator: 'user',
        processName: `${req.method} ${req.originalUrl || req.url}`,
        businessProcessId,
      },
      () => {
        const activeId = this.processContext.getBusinessProcessId();
        if (activeId) {
          res.setHeader('x-business-process-id', activeId);
        }
        next();
      },
    );
  }
}
