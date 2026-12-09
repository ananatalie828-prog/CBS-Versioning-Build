import { LOGO_MAX_BYTES, LOGO_MAX_PX, pngName } from "../../station-logo";

/**
 * Turns an uploaded logo (PNG or JPEG) into the PNG the hub keeps: no
 * bigger than the frame, and the one file the sample frame, the preview MP4
 * and Premiere all use. Runs in the browser; nothing is sent anywhere.
 */

export class LogoError extends Error {}

/**
 * PNG and JPEG only (the newsroom's choice, 20261208). HEIC was dropped:
 * Chrome and Firefox can't read it (Chrome refused a test HEIC that day), and
 * every browser converter found is built on libheif, which is LGPL-3.0.
 */
const isAccepted = (f: File) => /^image\/(png|jpeg)$/i.test(f.type) || (!f.type && /\.(png|jpe?g)$/i.test(f.name));

export interface LogoImage {
  blob: Blob;
  fileName: string;
  width: number;
  height: number;
  /** No see-through pixels, so it shows as a box. */
  opaque: boolean;
}

export async function logoToPng(file: File): Promise<LogoImage> {
  if (!isAccepted(file)) throw new LogoError("Upload a PNG or JPEG. A logo in another format can be saved as a PNG first, for example from Preview on a Mac.");
  if (file.size > LOGO_MAX_BYTES) throw new LogoError(`That file is ${Math.round(file.size / 1024 / 1024)} MB. A logo should be well under ${LOGO_MAX_BYTES / 1024 / 1024} MB.`);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new LogoError("That file couldn't be read as a picture. Try saving it again as a PNG.");
  }
  try {
    const k = Math.min(1, LOGO_MAX_PX / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * k));
    const height = Math.max(1, Math.round(bitmap.height * k));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new LogoError("This browser couldn't prepare the logo.");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);
    const alpha = ctx.getImageData(0, 0, width, height).data;
    let opaque = true;
    for (let i = 3; i < alpha.length; i += 4) {
      if (alpha[i] < 255) {
        opaque = false;
        break;
      }
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new LogoError("This browser couldn't save the logo as a PNG.");
    return { blob, fileName: pngName(file.name), width, height, opaque };
  } finally {
    bitmap.close();
  }
}
