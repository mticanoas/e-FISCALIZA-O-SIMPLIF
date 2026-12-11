import { Attachment } from '../types';

export interface ProcessedImageResult {
  attachment?: Attachment;
  error?: string;
}

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;
const COMPRESS_THRESHOLD_BYTES = 350 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Falha ao ler arquivo de imagem.'));
      }
    };
    reader.onerror = () => reject(new Error('Erro de leitura ao acessar o arquivo.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Formato de imagem não suportado pelo navegador.'));
    img.src = dataUrl;
  });
}

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.round((base64.length * 3) / 4);
}

export async function processImageFile(file: File): Promise<ProcessedImageResult> {
  const isImageMime = file.type.startsWith('image/');
  const hasImageExt = /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name);

  if (!isImageMime && !hasImageExt) {
    return {
      error: `O arquivo "${file.name}" não é uma imagem válida. Utilize JPG, PNG ou WEBP.`,
    };
  }

  let dataUrl: string;
  try {
    dataUrl = await readFileAsDataUrl(file);
  } catch (err) {
    return {
      error: `Não foi possível ler "${file.name}": ${(err as Error).message}`,
    };
  }

  const capturedAt = file.lastModified
    ? new Date(file.lastModified).toISOString()
    : new Date().toISOString();

  let finalDataUrl = dataUrl;
  let finalType = file.type || 'image/jpeg';

  // Tenta redimensionar/otimizar quando seguro, preservando nitidez para comprovação
  try {
    const img = await loadImage(dataUrl);
    const needsResize = img.width > MAX_DIMENSION || img.height > MAX_DIMENSION;
    const needsCompress = file.size > COMPRESS_THRESHOLD_BYTES;
    const isNonStandardPdfType = !['image/jpeg', 'image/jpg', 'image/png'].includes(
      finalType.toLowerCase()
    );

    if (needsResize || needsCompress || isNonStandardPdfType) {
      const scale = needsResize
        ? Math.min(MAX_DIMENSION / img.width, MAX_DIMENSION / img.height)
        : 1;
      const targetWidth = Math.max(1, Math.round(img.width * scale));
      const targetHeight = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
        const compressed = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
        if (compressed && compressed.startsWith('data:image/jpeg')) {
          finalDataUrl = compressed;
          finalType = 'image/jpeg';
        }
      }
    }
  } catch {
    // Se não for possível decodificar em canvas, preserva o arquivo original sem descartar silenciosamente
    if (!finalDataUrl.startsWith('data:image/')) {
      return {
        error: `O formato da foto "${file.name}" não pôde ser processado neste navegador. Tente converter para JPG ou PNG.`,
      };
    }
  }

  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

  return {
    attachment: {
      id,
      name: file.name,
      type: finalType,
      data: finalDataUrl,
      capturedAt,
      sizeBytes: estimateBase64Bytes(finalDataUrl),
    },
  };
}
