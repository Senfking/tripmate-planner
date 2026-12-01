// Prepares a receipt file for AI scanning and storage.
//
// Phone photos are 3-8 MB (and HEIC on iOS gallery picks). Sending them raw is
// slow on mobile data and can exceed the AI's 5 MB image limit, so photos are
// decoded in the browser and re-encoded as a ~1-2 MB JPEG capped at
// MAX_EDGE px on the long side. PDFs are passed through unchanged.

const MAX_EDGE = 2000;
const JPEG_QUALITY = 0.85;
const MAX_PDF_BYTES = 10 * 1024 * 1024;

export type PreparedReceipt = {
  /** File to upload to storage (compressed JPEG or the original PDF). */
  file: File;
  /** data: URL sent to the scan-receipt edge function. */
  dataUrl: string;
  /** Object URL for an on-screen preview (images only). Revoke when done. */
  previewUrl: string | null;
  kind: "image" | "pdf";
};

export class ReceiptFileError extends Error {}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(blob);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("decode failed"));
    img.src = src;
  });
}

function isPdf(file: File) {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

export async function prepareReceipt(file: File): Promise<PreparedReceipt> {
  if (isPdf(file)) {
    if (file.size > MAX_PDF_BYTES) {
      throw new ReceiptFileError("That PDF is over 10 MB. Try a screenshot of the receipt instead.");
    }
    const pdf = file.type === "application/pdf" ? file : new File([file], file.name, { type: "application/pdf" });
    return { file: pdf, dataUrl: await readAsDataUrl(pdf), previewUrl: null, kind: "pdf" };
  }

  // <img> decoding handles HEIC on iOS Safari, which is where HEIC files come from.
  const srcUrl = URL.createObjectURL(file);
  let img: HTMLImageElement;
  try {
    img = await loadImage(srcUrl);
  } catch {
    URL.revokeObjectURL(srcUrl);
    throw new ReceiptFileError("Couldn't open that image. Try a JPG or PNG, or take a photo instead.");
  }

  const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    URL.revokeObjectURL(srcUrl);
    throw new ReceiptFileError("Couldn't process that image.");
  }
  // White background so transparent PNG screenshots stay legible as JPEG.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  URL.revokeObjectURL(srcUrl);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
  if (!blob) throw new ReceiptFileError("Couldn't process that image.");

  const base = file.name.replace(/\.[^.]+$/, "") || "receipt";
  const jpeg = new File([blob], `${base}.jpg`, { type: "image/jpeg" });
  return {
    file: jpeg,
    dataUrl: await readAsDataUrl(jpeg),
    previewUrl: URL.createObjectURL(jpeg),
    kind: "image",
  };
}

/** User-facing message for a scan-receipt error response. */
export function scanErrorMessage(code: string | undefined, fallback?: string): string {
  switch (code) {
    case "not_a_receipt":
      return "That doesn't look like a receipt. Try another photo or fill it in manually.";
    case "unsupported_type":
      return "Unsupported file. Use a photo or a PDF.";
    case "too_large":
      return "That file is too large. Try a photo instead.";
    case "rate_limited":
      return "You've scanned a lot of receipts this hour. Try again shortly.";
    default:
      return fallback || "Couldn't read the receipt. You can fill it in manually.";
  }
}
