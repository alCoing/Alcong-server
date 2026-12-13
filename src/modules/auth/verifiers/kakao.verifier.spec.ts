import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-code';
import { AppConfigService } from '../../../config/app-config.service';
import { KakaoVerifier } from './kakao.verifier';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const configWith = (appId?: string) =>
  ({ get: (key: string) => (key === 'KAKAO_APP_ID' ? appId : undefined) }) as AppConfigService;

const codeOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as AppException).code;
  }
  return 'resolved';
};

describe('KakaoVerifier', () => {
  const fetchMock = jest.fn<Promise<Response>, [string, RequestInit?]>();

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  const tokenInfo = (appId: number) => json(200, { id: 42, expires_in: 3600, app_id: appId });
  const me = () =>
    json(200, { id: 42, kakao_account: { email: 'a@b.c', profile: { nickname: '민우' } } });

  it('accepts a token issued for our app', async () => {
    fetchMock.mockResolvedValueOnce(tokenInfo(1234)).mockResolvedValueOnce(me());
    const profile = await new KakaoVerifier(configWith('1234')).verify('token');
    expect(profile).toEqual({ providerUserId: '42', email: 'a@b.c', name: '민우' });
    expect(fetchMock.mock.calls[0][0]).toContain('/v1/user/access_token_info');
  });

  it('rejects a token issued for another Kakao app', async () => {
    fetchMock.mockResolvedValueOnce(tokenInfo(9999));
    expect(await codeOf(new KakaoVerifier(configWith('1234')).verify('token'))).toBe(
      ErrorCode.INVALID_SOCIAL_TOKEN,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects an invalid or expired token', async () => {
    fetchMock.mockResolvedValueOnce(json(401, { code: -401 }));
    expect(await codeOf(new KakaoVerifier(configWith('1234')).verify('token'))).toBe(
      ErrorCode.INVALID_SOCIAL_TOKEN,
    );
  });

  it('is unavailable when KAKAO_APP_ID is not configured', async () => {
    expect(await codeOf(new KakaoVerifier(configWith(undefined)).verify('token'))).toBe(
      ErrorCode.SOCIAL_PROVIDER_UNAVAILABLE,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is unavailable when Kakao cannot be reached', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network'));
    expect(await codeOf(new KakaoVerifier(configWith('1234')).verify('token'))).toBe(
      ErrorCode.SOCIAL_PROVIDER_UNAVAILABLE,
    );
  });
});
