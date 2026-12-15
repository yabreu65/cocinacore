import { RECEIPT_MAX_BYTES } from './receipt-import';

export async function preparePhoto(file: File): Promise<Blob> {
  if (file.size === 0 || file.size > 20 * 1024 * 1024)
    throw new Error('Elige una foto de hasta 20 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > 60000000)
      throw new Error('La foto es demasiado grande.');
    // Strip metadata, retain a useful resolution for small print, limit network size.
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo preparar la foto.');
    const ratio = Math.min(1, 2600 / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.78, 0.65, 0.5]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', quality)
      );
      if (blob && blob.size <= RECEIPT_MAX_BYTES) return blob;
    }
    throw new Error('Acerca la cámara y vuelve a tomar una foto más pequeña.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
