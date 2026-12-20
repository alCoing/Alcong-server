/** 데이트 기록 관련 수치 (명세 §4.5 ~ §4.9) */
export const DATE_CONFIG = {
  /** 이 시간이 지나도 진행 중이면 자동 종료 */
  maxActiveHours: 12,
  locations: {
    /** 한 번에 올릴 수 있는 포인트 수 */
    batchMax: 500,
    /** 정확도(m)가 이보다 나쁘면 버린다 */
    maxAccuracyM: 100,
    /** 종료 후에도 이 시간(분) 안에는 남은 포인트 업로드를 받는다 */
    lateUploadMinutes: 10,
    /** 서버 시각보다 이만큼(초)까지 앞선 기록 시각은 허용 (기기 시계 오차) */
    clockSkewSeconds: 60,
  },
  summary: {
    /** 두 포인트 사이 속도가 이보다 빠르면(m/s) GPS 튐으로 보고 버린다 */
    glitchSpeedMps: 50,
    /** 지도용 경로 단순화 허용 오차(m, Douglas-Peucker) */
    simplifyToleranceM: 10,
    /** 실패 시 재시도 횟수 포함 총 시도 */
    attempts: 3,
    retryDelayMs: 30_000,
    /** 종료 후 늦게 올라온 포인트가 있으면 이만큼 기다렸다가 다시 계산 */
    lateRecalcDelayMs: 30_000,
  },
  stays: {
    /** 첫 포인트 기준 이 반경(m) 안에 계속 있으면 같은 곳 */
    radiusM: 100,
    /** 이 시간(분) 이상 머물러야 머문 곳 */
    minMinutes: 10,
    /** 반경 밖으로 튄 포인트가 이 개수 이하로 연달아 나오면 구간을 끊지 않는다 */
    maxOutliers: 1,
    /** 사용자가 바꾸는 장소 이름 최대 길이 */
    placeNameMaxLength: 40,
  },
  photos: {
    /** 데이트 시작 전·종료 후 이 시간(분)까지 찍힌 사진은 받는다 */
    rangeMarginMinutes: 30,
    /** EXIF 위치가 없을 때 이 시간(분) 안의 경로 포인트로 위치를 추정 */
    routeMatchMinutes: 10,
    /** 썸네일 긴 변(px) */
    thumbMaxPx: 512,
    /** 표시용 이미지 긴 변(px) */
    displayMaxPx: 1600,
    jpegQuality: 82,
    /** 이미지 생성 시도 횟수(재시도 포함) */
    attempts: 3,
    retryDelayMs: 10_000,
    clientAssetIdMaxLength: 200,
  },
  geocoding: {
    /** 근처 장소를 찾을 반경(m) */
    searchRadiusM: 50,
    /** 카카오 카테고리 그룹: 카페, 음식점, 관광명소, 문화시설, 숙박, 대형마트, 편의점 */
    categories: ['CE7', 'FD6', 'AT4', 'CT1', 'AD5', 'MT1', 'CS2'],
    /** 캐시 키 좌표 소수 자릿수 (4자리 ≈ 11m) */
    cacheDecimals: 4,
    cacheTtlDays: 30,
    timeoutMs: 3_000,
  },
} as const;
