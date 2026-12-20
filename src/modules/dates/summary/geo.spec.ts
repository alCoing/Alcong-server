import { detectStays, dropGlitches, haversine, pathLength, simplify, TrackPoint } from './geo';

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 10, 3, 0, 0);

/** 위도 1도 ≈ 111.2km. 북쪽으로 m 만큼 */
const north = (lat: number, m: number): number => lat + m / 111_195;

/** 한 곳에서 minutes 동안 1분 간격, 반경 20m 안에서 흔들리는 포인트 */
function linger(lat: number, lng: number, fromMin: number, minutes: number): TrackPoint[] {
  return Array.from({ length: minutes + 1 }, (_, k) => ({
    lat: north(lat, (k % 3) * 10),
    lng,
    t: T0 + (fromMin + k) * MIN,
  }));
}

/** a 에서 b 로 1분마다 step m 씩 북쪽으로 걷기 */
function walk(lat: number, lng: number, fromMin: number, minutes: number, stepM: number) {
  return Array.from({ length: minutes }, (_, k) => ({
    lat: north(lat, (k + 1) * stepM),
    lng,
    t: T0 + (fromMin + k + 1) * MIN,
  }));
}

const STAY_OPTS = { radiusM: 100, minDurationMs: 10 * MIN, maxOutliers: 1 };

describe('geo', () => {
  it('haversine: 서울시청 → 광화문 ≈ 870m', () => {
    const d = haversine({ lat: 37.5663, lng: 126.9779 }, { lat: 37.5742, lng: 126.9768 });
    expect(d).toBeGreaterThan(860);
    expect(d).toBeLessThan(890);
  });

  it('pathLength sums segments and dropGlitches removes a 1km jump within 10s', () => {
    const base = 37.5;
    const pts: TrackPoint[] = [
      { lat: base, lng: 127, t: T0 },
      { lat: north(base, 100), lng: 127, t: T0 + 60_000 },
      { lat: north(base, 1_100), lng: 127, t: T0 + 70_000 }, // 튐
      { lat: north(base, 200), lng: 127, t: T0 + 120_000 },
    ];
    expect(pathLength(pts)).toBeGreaterThan(1_900);
    const clean = dropGlitches(pts, 50);
    expect(clean).toHaveLength(3);
    expect(pathLength(clean)).toBeCloseTo(200, 0);
  });

  it('simplify keeps the corners of an L-shaped path within tolerance', () => {
    const straight = Array.from({ length: 50 }, (_, k) => ({ lat: north(37.5, k * 20), lng: 127 }));
    const corner = straight[straight.length - 1];
    const east = Array.from({ length: 50 }, (_, k) => ({
      lat: corner.lat + (k % 2) * 0.00002, // 2m 흔들림
      lng: 127 + ((k + 1) * 20) / 88_000,
    }));
    const simplified = simplify([...straight, ...east], 10);
    expect(simplified).toHaveLength(3);
    expect(simplified[0]).toBe(straight[0]);
    expect(simplified[1]).toBe(corner);
  });

  it('detects cafe 1h → walk → restaurant 1h as two stays', () => {
    const cafe = { lat: 37.5445, lng: 127.0557 };
    const walking = walk(cafe.lat, cafe.lng, 60, 15, 80); // 15분 동안 1.2km
    const restaurant = walking[walking.length - 1];
    const track = [
      ...linger(cafe.lat, cafe.lng, 0, 60),
      ...walking,
      ...linger(restaurant.lat, restaurant.lng, 76, 60),
    ];

    const stays = detectStays(track, STAY_OPTS);
    expect(stays).toHaveLength(2);
    expect(stays[0].arrivedAt).toBe(T0);
    expect(stays[0].durationSec).toBeGreaterThanOrEqual(60 * 60);
    expect(haversine(stays[0], cafe)).toBeLessThan(30);
    expect(stays[1].leftAt).toBe(T0 + 136 * MIN);
    expect(haversine(stays[1], restaurant)).toBeLessThan(30);
  });

  it('does not split a stay for a single outlier, but does for two in a row', () => {
    const lat = 37.5;
    const lng = 127;
    const before = linger(lat, lng, 0, 10);
    const after = linger(lat, lng, 12, 10);
    const outlier = { lat: north(lat, 500), lng, t: T0 + 11 * MIN };

    const one = detectStays([...before, outlier, ...after], STAY_OPTS);
    expect(one).toHaveLength(1);
    expect(one[0].durationSec).toBe(22 * 60);

    const two = detectStays(
      [...before, outlier, { ...outlier, t: T0 + 11.5 * MIN }, ...after],
      STAY_OPTS,
    );
    expect(two).toHaveLength(2);
  });

  it('ignores short stops', () => {
    expect(detectStays(linger(37.5, 127, 0, 5), STAY_OPTS)).toEqual([]);
    expect(detectStays(walk(37.5, 127, 0, 30, 150), STAY_OPTS)).toEqual([]);
  });
});
