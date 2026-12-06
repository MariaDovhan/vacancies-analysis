import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { AppLoggerService } from '../common/logger/app-logger.service';
import { EmptyQueryPipe } from '../common/pipes/empty-query.pipe';
import { PositiveIntPipe } from '../common/pipes/positive-int.pipe';
import { MarketProfileResponse, MarketService } from './market.service';
import { MarketDictionaries } from './repositories/market.repository.interface';

@Controller('api/market')
export class MarketController {
  constructor(
    @Inject(MarketService) private readonly marketService: MarketService,
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
  ) {}

  @Get('dictionaries')
  async getDictionaries(
    @Query(EmptyQueryPipe) _query: Record<string, never>,
  ): Promise<MarketDictionaries> {
    this.logger.info('MarketController', 'GET /api/market/dictionaries');
    return this.marketService.getDictionaries();
  }

  @Get('profiles/:professionId/:experienceId')
  async getProfile(
    @Param('professionId', PositiveIntPipe) professionId: number,
    @Param('experienceId', PositiveIntPipe) experienceId: number,
    @Query(EmptyQueryPipe) _query: Record<string, never>,
  ): Promise<MarketProfileResponse> {
    this.logger.info('MarketController', 'GET /api/market/profiles/:professionId/:experienceId', {
      professionId,
      experienceId,
    });
    return this.marketService.getProfile(professionId, experienceId);
  }
}
