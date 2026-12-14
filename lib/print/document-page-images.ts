/**
 * 회사 자료(영업 표지·회사소개서)를 인쇄용 이미지 쪽으로 바꾼다. 이미지는 그대로, PDF는 쪽마다 그려서(최대 12쪽).
 * 브라우저에서만 쓴다(인쇄 직전).
 */
export const ATTACH_MAX_PAGES = 12;

export async function documentPageImages(url: string, contentType: string): Promise<string[]> {
  if (contentType !== "application/pdf") return [url];
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const pdf = await pdfjs.getDocument({ url }).promise;
  const images: string[] = [];
  try {
    for (let number = 1; number <= Math.min(pdf.numPages, ATTACH_MAX_PAGES); number += 1) {
      const page = await pdf.getPage(number);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("이 브라우저에서는 PDF를 그릴 수 없습니다.");
      await page.render({ canvas, canvasContext: context, viewport }).promise;
      images.push(canvas.toDataURL("image/jpeg", 0.9));
      page.cleanup();
    }
  } finally { await pdf.destroy(); }
  return images;
}
