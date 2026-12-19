import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get()
  getStatus(): string {
    return 'ok';
  }

  @Get('health')
  getHealth(): { status: string } {
    return { status: 'ok' };
  }

  @Get('version')
  getVersion(): { sha: string } {
    return {
      sha:
        process.env.COMMIT_SHA && process.env.COMMIT_SHA !== 'unknown'
          ? process.env.COMMIT_SHA
          : process.env.RENDER_GIT_COMMIT || 'unknown',
    };
  }
}
