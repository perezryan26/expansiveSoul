// Admin image upload (SPEC §9.2): resize in the browser to three WebP widths, then one
// multipart POST. The server hashes the 1600w file and stores all three in R2.

/** Mirrors IMAGE_WIDTHS in src/lib/site.ts (server-only module). */
const WIDTHS = [480, 960, 1600] as const;

async function resize(bitmap: ImageBitmap, max: number) {
  const width = Math.min(max, bitmap.width); // never upscale
  const height = Math.round((bitmap.height * width) / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser can’t resize images.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.82));
  // Browsers without a WebP encoder silently fall back to PNG.
  if (blob?.type !== 'image/webp')
    throw new Error(
      'This browser can’t save WebP images. Try a current Chrome, Firefox or Safari.',
    );
  return blob;
}

/**
 * Resize and upload one picked image. `onProgress` gets 0–1 (resize is the first 20%).
 * Rejects with a user-facing message.
 */
export async function uploadImage(
  file: File,
  onProgress: (p: number) => void = () => {},
): Promise<{ key: string; url: string }> {
  if (!file.type.startsWith('image/'))
    throw new Error(`“${file.name}” isn’t an image. Choose a JPEG, PNG or WebP file.`);
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(`“${file.name}” couldn’t be read. Try a JPEG or PNG.`);
  });
  const form = new FormData();
  try {
    for (const [i, w] of WIDTHS.entries()) {
      form.append(`w${w}`, await resize(bitmap, w), `w${w}.webp`);
      onProgress((0.2 * (i + 1)) / WIDTHS.length);
    }
  } finally {
    bitmap.close();
  }

  // XHR, not fetch: fetch has no upload progress.
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/admin/upload');
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) =>
      e.lengthComputable && onProgress(0.2 + (0.8 * e.loaded) / e.total);
    xhr.onload = () =>
      xhr.status === 200
        ? resolve(xhr.response)
        : reject(
            new Error(`“${file.name}” didn’t upload. It may be too large; try a smaller image.`),
          );
    xhr.onerror = () => reject(new Error(`“${file.name}” didn’t upload. Check your connection.`));
    xhr.send(form);
  });
}
