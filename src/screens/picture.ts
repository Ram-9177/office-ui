/**
 * Pictures and signatures for the office's editor (Batch 34). A picture is checked here by what its
 * bytes are, before it is added, and the server checks it again on every save: only a real PNG or
 * JPEG, at most 5 MB. A picture is kept inside the paper, so it never points at a website.
 */

export const PICTURE_BYTES = 5 * 1024 * 1024;
export const PICTURE_COUNT = 20;
/** How wide a picture may be shown on the page, in screen pixels. */
export const PICTURE_WIDTHS = [
  [160, 'Small'],
  [320, 'Medium'],
  [480, 'Large'],
  [640, 'Full width'],
] as const;

export interface PictureFile {
  src: string;
  width: number;
  height: number;
}

function sizeOf(bytes: Uint8Array): { kind: 'png' | 'jpeg'; width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 24 && png.every((b, i) => bytes[i] === b))
    return { kind: 'png', width: view.getUint32(16), height: view.getUint32(20) };
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1]!;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return { kind: 'jpeg', height: view.getUint16(at + 5), width: view.getUint16(at + 7) };
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

const base64 = (bytes: Uint8Array) => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

/** A chosen file as a picture to add, or a sentence saying why it cannot be added. */
export async function pictureFromFile(file: File): Promise<PictureFile | string> {
  if (file.size > PICTURE_BYTES)
    return 'A picture can be at most 5 MB. Make it smaller and add it again.';
  const bytes = new Uint8Array(await file.arrayBuffer());
  const found = sizeOf(bytes);
  if (found === null) return 'Only a PNG or a JPEG picture can be added.';
  if (found.width < 1 || found.height < 1 || found.width > 12_000 || found.height > 12_000)
    return 'This picture is too large in pixels. Make it smaller and add it again.';
  return {
    src: `data:image/${found.kind};base64,${base64(bytes)}`,
    width: found.width,
    height: found.height,
  };
}

/** The width a picture is first shown at: its own, but never wider than the page. */
export const firstWidth = (natural: number) => Math.max(24, Math.min(480, natural));
