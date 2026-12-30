/** 파일 안의 중복 후보 전용. 원장 저장 키와 분리해 배송지의 층·호수·하이픈을 유지한다. */
export function customerDeliveryKey(number: string, sub: string, address: string) {
  const digits = number.replace(/\D/g, "");
  const place = address.trim().replace(/\s+/g, " ");
  if (digits.length !== 10 || !place) return "";
  return JSON.stringify([digits, sub.trim(), place]);
}
