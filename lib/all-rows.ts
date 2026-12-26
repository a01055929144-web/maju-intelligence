/** 서버가 한 번에 주는 행 수(기본 1,000)에서 잘리지 않게 끝까지 읽는다. path에는 겹치지 않는 고정된 order가 있어야 한다. */
export async function allRows<T>(read: (path: string) => Promise<T[]>, path: string, size = 500) {
  const rows: T[] = [];
  for (;;) {
    const part = await read(`${path}&limit=${size}&offset=${rows.length}`);
    rows.push(...part);
    if (part.length < size) return rows;
  }
}
