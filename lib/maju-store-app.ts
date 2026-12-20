const STORE_APP_HOST = "maju-intelligence-store.vercel.app";
export const MAJU_STORE_APP_ORIGIN = `https://${STORE_APP_HOST}`;
export const MAJU_STORE_KAKAO_CALLBACK = `${MAJU_STORE_APP_ORIGIN}/api/auth/kakao/callback`;

export function isMajuStoreAppHost(hostname: string): boolean {
  return hostname === STORE_APP_HOST;
}

export function isMajuStoreAppRequest(request: Request): boolean {
  const host = request.headers.get("host");
  return isMajuStoreAppHost(new URL(request.url).hostname) || host === STORE_APP_HOST || host === `${STORE_APP_HOST}:443`;
}
