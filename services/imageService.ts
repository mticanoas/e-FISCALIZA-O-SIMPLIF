import { Attachment, AttachmentSource } from '../types';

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

function readAsciiString(view: DataView, start: number, length: number): string {
  let out = '';
  const maxEnd = Math.min(view.byteLength, start + length);
  for (let i = start; i < maxEnd; i += 1) {
    const code = view.getUint8(i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out.trim();
}

function parseExifDateTimeString(raw: string, offsetRaw?: string): string | undefined {
  const match = raw.match(/^(\d{4}):(\d{2}):(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/);
  if (!match) return undefined;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  if (
    year < 1990 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return undefined;
  }

  if (offsetRaw && /^[+-]\d{2}:\d{2}$/.test(offsetRaw)) {
    const isoWithOffset = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}${offsetRaw}`;
    const parsedWithOffset = new Date(isoWithOffset);
    if (!Number.isNaN(parsedWithOffset.getTime())) {
      return parsedWithOffset.toISOString();
    }
  }

  const localDate = new Date(year, month - 1, day, hour, minute, second);
  if (
    Number.isNaN(localDate.getTime()) ||
    localDate.getFullYear() !== year ||
    localDate.getMonth() !== month - 1 ||
    localDate.getDate() !== day
  ) {
    return undefined;
  }

  return localDate.toISOString();
}

/**
 * Extrai a data/hora original de captura dos metadados EXIF (DateTimeOriginal 0x9003 ou DateTimeDigitized 0x9004)
 * de imagens JPEG. Nunca utiliza file.lastModified como substituto.
 */
export function extractExifCaptureDateFromBuffer(buffer: ArrayBuffer): string | undefined {
  if (buffer.byteLength < 12) return undefined;
  const view = new DataView(buffer);

  // Verifica marcador SOI JPEG (0xFFD8)
  if (view.getUint16(0, false) !== 0xffd8) return undefined;

  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    if (view.getUint8(offset) !== 0xff) break;
    const marker = view.getUint8(offset + 1);
    offset += 2;

    // SOS (início dos dados da imagem) ou EOI
    if (marker === 0xda || marker === 0xd9) break;

    if (offset + 2 > view.byteLength) break;
    const segmentLength = view.getUint16(offset, false);
    if (segmentLength < 2 || offset + segmentLength > view.byteLength) break;

    // APP1 (0xE1) contendo cabeçalho "Exif\0\0"
    if (marker === 0xe1 && segmentLength >= 14) {
      const exifHeader = readAsciiString(view, offset + 2, 6);
      if (exifHeader === 'Exif') {
        const tiffStart = offset + 8;
        if (tiffStart + 8 > view.byteLength) return undefined;

        const endianTag = view.getUint16(tiffStart, false);
        const littleEndian = endianTag === 0x4949; // "II"
        if (!littleEndian && endianTag !== 0x4d4d) return undefined; // "MM"

        if (view.getUint16(tiffStart + 2, littleEndian) !== 42) return undefined;
        const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
        const ifd0Pos = tiffStart + firstIfdOffset;
        if (ifd0Pos + 2 > view.byteLength) return undefined;

        const readExifSubIfd = (subIfdPos: number): string | undefined => {
          if (subIfdPos + 2 > view.byteLength) return undefined;
          const entries = view.getUint16(subIfdPos, littleEndian);
          let dateTimeOriginal: string | undefined;
          let dateTimeDigitized: string | undefined;
          let offsetTimeOriginal: string | undefined;

          for (let i = 0; i < entries; i += 1) {
            const entryPos = subIfdPos + 2 + i * 12;
            if (entryPos + 12 > view.byteLength) break;

            const tag = view.getUint16(entryPos, littleEndian);
            const type = view.getUint16(entryPos + 2, littleEndian);
            const count = view.getUint32(entryPos + 4, littleEndian);

            // Tipo ASCII = 2
            if (type !== 2 || count === 0) continue;

            const valuePos =
              count <= 4 ? entryPos + 8 : tiffStart + view.getUint32(entryPos + 8, littleEndian);
            if (valuePos + count > view.byteLength) continue;

            if (tag === 0x9003) {
              dateTimeOriginal = readAsciiString(view, valuePos, count);
            } else if (tag === 0x9004) {
              dateTimeDigitized = readAsciiString(view, valuePos, count);
            } else if (tag === 0x9011) {
              offsetTimeOriginal = readAsciiString(view, valuePos, count);
            }
          }

          const rawDate = dateTimeOriginal || dateTimeDigitized;
          if (!rawDate) return undefined;
          return parseExifDateTimeString(rawDate, offsetTimeOriginal);
        };

        const ifd0Entries = view.getUint16(ifd0Pos, littleEndian);
        for (let i = 0; i < ifd0Entries; i += 1) {
          const entryPos = ifd0Pos + 2 + i * 12;
          if (entryPos + 12 > view.byteLength) break;
          const tag = view.getUint16(entryPos, littleEndian);
          if (tag === 0x8769) {
            const exifIfdOffset = view.getUint32(entryPos + 8, littleEndian);
            return readExifSubIfd(tiffStart + exifIfdOffset);
          }
        }
      }
    }

    offset += segmentLength;
  }

  return undefined;
}

async function extractVerifiedCaptureDate(file: File): Promise<string | undefined> {
  try {
    if (typeof file.arrayBuffer !== 'function') return undefined;
    const buffer = await file.arrayBuffer();
    return extractExifCaptureDateFromBuffer(buffer);
  } catch {
    return undefined;
  }
}

export async function processImageFile(
  file: File,
  source: AttachmentSource = 'file'
): Promise<ProcessedImageResult> {
  const isImageMime = file.type.startsWith('image/');
  const hasImageExt = /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name);

  if (!isImageMime && !hasImageExt) {
    return {
      error: `O arquivo "${file.name}" não é uma imagem válida. Utilize JPG, PNG ou WEBP.`,
    };
  }

  // Extrai data de captura exclusivamente de metadados EXIF verificáveis antes de qualquer reprocessamento
  const verifiedExifCaptureDate = await extractVerifiedCaptureDate(file);
  const attachedAt = new Date().toISOString();

  let dataUrl: string;
  try {
    dataUrl = await readFileAsDataUrl(file);
  } catch (err) {
    return {
      error: `Não foi possível ler "${file.name}": ${(err as Error).message}`,
    };
  }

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
      source,
      caption: '',
      attachedAt,
      capturedAt: verifiedExifCaptureDate,
      capturedAtVerified: Boolean(verifiedExifCaptureDate),
      sizeBytes: estimateBase64Bytes(finalDataUrl),
    },
  };
}
