/** 경로 계산용 순수 함수 (명세 §4.7). DB·설정에 의존하지 않아 단위 테스트가 쉽다 */

export interface TrackPoint {
  lat: number;
  lng: number;
  /** epoch ms */
  t: number;
}

export interface Stay {
  lat: number;
  lng: number;
  arrivedAt: number;
  leftAt: number;
  durationSec: number;
}

const EARTH_RADIUS_M = 6_371_008.8;
const toRad = (deg: number): number => (deg * Math.PI) / 180;

/** 두 좌표 사이 거리(m) */
export function haversine(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * 직전 유효 포인트에서 비정상 속도로 튄 포인트를 버린다.
 * 시간이 같은데 위치가 다른 포인트도 튐으로 본다.
 */
export function dropGlitches(points: TrackPoint[], maxSpeedMps: number): TrackPoint[] {
  const kept: TrackPoint[] = [];
  for (const p of points) {
    const prev = kept[kept.length - 1];
    if (prev) {
      const d = haversine(prev, p);
      const dt = (p.t - prev.t) / 1000;
      if (dt <= 0 ? d > 0 : d / dt > maxSpeedMps) continue;
    }
    kept.push(p);
  }
  return kept;
}

/** 연속 포인트 사이 거리 합(m) */
export function pathLength(points: TrackPoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += haversine(points[i - 1], points[i]);
  return total;
}

/** 기준점 주변 평면 근사 좌표(m) */
function project(origin: { lat: number; lng: number }, p: { lat: number; lng: number }) {
  const x = toRad(p.lng - origin.lng) * EARTH_RADIUS_M * Math.cos(toRad(origin.lat));
  const y = toRad(p.lat - origin.lat) * EARTH_RADIUS_M;
  return { x, y };
}

/** 점 p 와 선분 ab 사이 거리(m) */
function segmentDistance(
  p: { lat: number; lng: number },
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const P = project(a, p);
  const B = project(a, b);
  const len2 = B.x * B.x + B.y * B.y;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (P.x * B.x + P.y * B.y) / len2));
  return Math.hypot(P.x - t * B.x, P.y - t * B.y);
}

/** Douglas-Peucker 단순화. 재귀 대신 스택을 써서 긴 경로에서도 안전 */
export function simplify<T extends { lat: number; lng: number }>(
  points: T[],
  toleranceM: number,
): T[] {
  if (points.length <= 2) return [...points];
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop() as [number, number];
    let maxDist = 0;
    let index = -1;
    for (let i = start + 1; i < end; i++) {
      const d = segmentDistance(points[i], points[start], points[end]);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (index !== -1 && maxDist > toleranceM) {
      keep[index] = true;
      stack.push([start, index], [index, end]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

export interface StayOptions {
  radiusM: number;
  minDurationMs: number;
  /** 연달아 반경 밖으로 튄 포인트를 이 개수까지는 무시 */
  maxOutliers: number;
}

/**
 * 머문 곳 찾기: 첫 포인트 기준 반경 안에 계속 있는 구간이 최소 시간 이상이면 머문 곳.
 * 중심은 구간 포인트 평균, 도착·출발은 구간 첫·마지막 포인트 시각.
 */
export function detectStays(points: TrackPoint[], opts: StayOptions): Stay[] {
  const stays: Stay[] = [];
  let i = 0;
  while (i < points.length) {
    const anchor = points[i];
    const cluster: TrackPoint[] = [anchor];
    let j = i + 1;
    let outliers = 0;
    let lastInside = i;
    while (j < points.length) {
      if (haversine(anchor, points[j]) <= opts.radiusM) {
        cluster.push(points[j]);
        lastInside = j;
        outliers = 0;
      } else if (++outliers > opts.maxOutliers) {
        break;
      }
      j++;
    }
    const first = cluster[0];
    const last = cluster[cluster.length - 1];
    if (cluster.length > 1 && last.t - first.t >= opts.minDurationMs) {
      stays.push({
        lat: cluster.reduce((sum, p) => sum + p.lat, 0) / cluster.length,
        lng: cluster.reduce((sum, p) => sum + p.lng, 0) / cluster.length,
        arrivedAt: first.t,
        leftAt: last.t,
        durationSec: Math.round((last.t - first.t) / 1000),
      });
      i = lastInside + 1;
    } else {
      i++;
    }
  }
  return stays;
}
