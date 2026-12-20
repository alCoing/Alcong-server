import { Module } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import { GeocodingProvider, NoopGeocodingProvider } from './geocoding-provider';
import { GeocodingService } from './geocoding.service';
import { KakaoGeocodingProvider } from './kakao.geocoding-provider';

@Module({
  providers: [
    {
      provide: GeocodingProvider,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService): GeocodingProvider => {
        const key = config.get('KAKAO_REST_API_KEY');
        return key ? new KakaoGeocodingProvider(key) : new NoopGeocodingProvider();
      },
    },
    GeocodingService,
  ],
  exports: [GeocodingService],
})
export class GeocodingModule {}
