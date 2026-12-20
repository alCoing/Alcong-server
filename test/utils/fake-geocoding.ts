import { GeocodingProvider, PlaceInfo } from '../../src/modules/geocoding/geocoding-provider';
import { haversine } from '../../src/modules/dates/summary/geo';

interface FakePlace {
  lat: number;
  lng: number;
  info: PlaceInfo;
}

/** 등록한 장소 중 200m 안의 가장 가까운 곳을 돌려주는 가짜 역지오코딩 */
export class FakeGeocodingProvider extends GeocodingProvider {
  readonly places: FakePlace[] = [];
  failing = false;
  calls = 0;

  add(lat: number, lng: number, placeName: string, address: string): void {
    this.places.push({ lat, lng, info: { placeName, address } });
  }

  async lookup(lat: number, lng: number): Promise<PlaceInfo> {
    this.calls++;
    if (this.failing) throw new Error('fake geocoding failure');
    const nearest = this.places
      .map((p) => ({ p, d: haversine(p, { lat, lng }) }))
      .filter(({ d }) => d <= 200)
      .sort((a, b) => a.d - b.d)[0];
    return nearest ? nearest.p.info : { placeName: null, address: null };
  }

  clear(): void {
    this.places.length = 0;
    this.failing = false;
    this.calls = 0;
  }
}
