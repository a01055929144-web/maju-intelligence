const STORE_APP_HOST = "maju-intelligence-store.vercel.app";

export function isMajuStoreAppHost(hostname: string): boolean {
  return hostname === STORE_APP_HOST;
}

export function kakaoRedirectUriForHost(hostname: string, existingUri?: string): string | undefined {
  return isMajuStoreAppHost(hostname) ? `https://${STORE_APP_HOST}/api/auth/kakao/callback` : existingUri;
}
