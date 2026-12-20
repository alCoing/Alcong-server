import { DATE_CONFIG } from '../../config/date';
import { GeocodingProvider, PlaceInfo } from './geocoding-provider';

const CATEGORY_URL = 'https://dapi.kakao.com/v2/local/search/category.json';
const ADDRESS_URL = 'https://dapi.kakao.com/v2/local/geo/coord2address.json';

interface CategoryResponse {
  documents: Array<{ place_name: string; distance: string }>;
}

interface AddressResponse {
  documents: Array<{
    road_address: { address_name: string } | null;
    address: { address_name: string } | null;
  }>;
}

/**
 * 카카오 로컬 API.
 * - 근처 장소: 카테고리별로 반경 안을 거리순 검색해 가장 가까운 곳
 * - 주소: 도로명 주소, 없으면 지번 주소
 * 좌표가 URL 에 들어가므로 오류 메시지에 URL 을 넣지 않는다.
 */
export class KakaoGeocodingProvider extends GeocodingProvider {
  constructor(private readonly apiKey: string) {
    super();
  }

  async lookup(lat: number, lng: number): Promise<PlaceInfo> {
    const { categories, searchRadiusM } = DATE_CONFIG.geocoding;
    const [places, address] = await Promise.all([
      Promise.all(
        categories.map((code) =>
          this.get<CategoryResponse>(CATEGORY_URL, {
            category_group_code: code,
            x: String(lng),
            y: String(lat),
            radius: String(searchRadiusM),
            sort: 'distance',
            size: '1',
          }),
        ),
      ),
      this.get<AddressResponse>(ADDRESS_URL, { x: String(lng), y: String(lat) }),
    ]);

    const nearest = places
      .flatMap((res) => res.documents)
      .sort((a, b) => Number(a.distance) - Number(b.distance))[0];
    const doc = address.documents[0];
    return {
      placeName: nearest?.place_name ?? null,
      address: doc?.road_address?.address_name ?? doc?.address?.address_name ?? null,
    };
  }

  private async get<T>(url: string, params: Record<string, string>): Promise<T> {
    const res = await fetch(`${url}?${new URLSearchParams(params).toString()}`, {
      headers: { Authorization: `KakaoAK ${this.apiKey}` },
      signal: AbortSignal.timeout(DATE_CONFIG.geocoding.timeoutMs),
    });
    if (!res.ok) throw new Error(`kakao local api failed status=${res.status}`);
    return (await res.json()) as T;
  }
}
