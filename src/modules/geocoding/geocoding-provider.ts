/** 좌표 → 근처 장소 이름·주소 */
export interface PlaceInfo {
  placeName: string | null;
  address: string | null;
}

/**
 * 역지오코딩 어댑터 (명세 §4.8). 실패하면 throw 하고, 호출하는 쪽이 이름 없이 진행한다.
 * 테스트에서는 가짜 구현으로 바꾼다.
 */
export abstract class GeocodingProvider {
  abstract lookup(lat: number, lng: number): Promise<PlaceInfo>;
}

/** KAKAO_REST_API_KEY 가 없을 때: 항상 이름 없음 */
export class NoopGeocodingProvider extends GeocodingProvider {
  async lookup(): Promise<PlaceInfo> {
    return { placeName: null, address: null };
  }
}
