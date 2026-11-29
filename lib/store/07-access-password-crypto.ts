import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * CX-71: 출입 비밀번호는 DB에 평문으로 두지 않는다. 서버에서 AES-256-GCM으로 암호화한 봉투만 저장한다.
 * 키는 서버 환경 값에만 둔다(DB·로그·화면에 값을 내지 않는다). 키가 없으면 저장·열람 모두 닫힌다(평문 저장 대체 경로 없음).
 *   STORE_ACCESS_PASSWORD_KEYS    = "k1:<base64 32바이트>[,k2:<base64 32바이트>]"  (열람용: 예전 키 포함)
 *   STORE_ACCESS_PASSWORD_KEY_ID  = 새로 저장할 때 쓸 키 이름(기본: 목록의 첫 키)
 */
export type AccessPasswordEnvelope = { v: 1; k: string; iv: string; tag: string; ct: string };

const AAD_PREFIX = "store-access-password-v1";

function keyRing(env: NodeJS.ProcessEnv): Map<string, Buffer> {
  const ring = new Map<string, Buffer>();
  for (const item of (env.STORE_ACCESS_PASSWORD_KEYS || "").split(",")) {
    const [id, value] = item.trim().split(":");
    const key = value ? Buffer.from(value, "base64") : null;
    if (id && /^[A-Za-z0-9_-]{1,64}$/.test(id) && key && key.length === 32) ring.set(id, key);
  }
  return ring;
}

// 매장(store_profile)에 묶는다: 다른 매장 칸으로 옮긴 암호문은 열리지 않는다.
const aad = (storeProfileId: string, keyId: string) => Buffer.from(JSON.stringify([AAD_PREFIX, storeProfileId, keyId]));

export function encryptAccessPassword(plain: string, storeProfileId: string, env: NodeJS.ProcessEnv = process.env): AccessPasswordEnvelope {
  const ring = keyRing(env);
  const keyId = env.STORE_ACCESS_PASSWORD_KEY_ID?.trim() || Array.from(ring.keys())[0];
  const key = keyId ? ring.get(keyId) : undefined;
  if (!key || !keyId) throw new Error("access_password_key_missing");
  if (!plain || Buffer.byteLength(plain) > 100) throw new Error("access_password_invalid");
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad(storeProfileId, keyId));
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return { v: 1, k: keyId, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), ct: ct.toString("base64") };
}

export function decryptAccessPassword(envelope: unknown, storeProfileId: string, env: NodeJS.ProcessEnv = process.env): string {
  try {
    const e = envelope as AccessPasswordEnvelope;
    const key = keyRing(env).get(e?.k);
    if (!key || e.v !== 1) throw new Error();
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(e.iv, "base64"));
    decipher.setAAD(aad(storeProfileId, e.k));
    decipher.setAuthTag(Buffer.from(e.tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(e.ct, "base64")), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("access_password_decrypt_failed");
  }
}
