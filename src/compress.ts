import * as fs from 'fs/promises';
import * as path from 'path';
import type { Sharp } from 'sharp';

const SUPPORTED = new Set(['.png', '.jpg', '.jpeg', '.webp']);

/** Images at or below this pixel count are treated as icons/UI (more aggressive OK). */
const ICON_PIXEL_LIMIT = 1024 * 1024;

type SharpFactory = (input?: Buffer | string, options?: { failOn?: string }) => Sharp;

let sharpFactory: SharpFactory | undefined;

async function getSharp(): Promise<SharpFactory> {
  if (!sharpFactory) {
    try {
      // Lazy-load so extension activate() still registers commands if native binary is missing.
      const mod = await import('sharp');
      sharpFactory = mod.default as unknown as SharpFactory;
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(
        `图片压缩引擎加载失败（当前平台可能缺少 sharp 原生库）。请重新安装匹配本机架构的 VSIX。\n${detail}`,
      );
    }
  }
  return sharpFactory;
}

export interface CompressOptions {
  quality: number;
  pngEffort: number;
  pngDither: number;
  overwrite: boolean;
  skipIfLarger: boolean;
}

export interface CompressResult {
  inputPath: string;
  outputPath: string;
  beforeBytes: number;
  afterBytes: number;
  savedBytes: number;
  skipped: boolean;
}

export function isSupportedImage(filePath: string): boolean {
  return SUPPORTED.has(path.extname(filePath).toLowerCase());
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export async function compressImage(filePath: string, options: CompressOptions): Promise<CompressResult> {
  const ext = path.extname(filePath).toLowerCase();
  if (!SUPPORTED.has(ext)) {
    throw new Error(`不支持的格式: ${ext}`);
  }

  const beforeStat = await fs.stat(filePath);
  const beforeBytes = beforeStat.size;
  const input = await fs.readFile(filePath);

  const sharp = await getSharp();
  let buffer: Buffer;

  switch (ext) {
    case '.png':
      buffer = await compressPng(sharp, input, options);
      break;
    case '.jpg':
    case '.jpeg':
      buffer = await compressJpeg(sharp, input, options);
      break;
    case '.webp':
      buffer = await compressWebp(sharp, input, options);
      break;
    default:
      throw new Error(`不支持的格式: ${ext}`);
  }

  const afterBytes = buffer.byteLength;
  const outputPath = options.overwrite
    ? filePath
    : filePath.replace(new RegExp(`${escapeRegExp(ext)}$`, 'i'), `.min${ext}`);

  if (options.skipIfLarger && afterBytes >= beforeBytes) {
    return {
      inputPath: filePath,
      outputPath: filePath,
      beforeBytes,
      afterBytes: beforeBytes,
      savedBytes: 0,
      skipped: true,
    };
  }

  await fs.writeFile(outputPath, buffer);

  return {
    inputPath: filePath,
    outputPath,
    beforeBytes,
    afterBytes,
    savedBytes: Math.max(0, beforeBytes - afterBytes),
    skipped: false,
  };
}

/**
 * Quality-first PNG compression.
 * - Icons / small UI: palette + no dither (small size, still sharp)
 * - Large / photo-like: palette at configured quality with dither (avoids banding/blur from over-quantizing)
 * Never races toward lower quality just to win on file size.
 */
async function compressPng(
  sharp: SharpFactory,
  input: Buffer,
  options: CompressOptions,
): Promise<Buffer> {
  const quality = clamp(options.quality, 1, 100);
  const effort = clamp(options.pngEffort, 1, 10);
  const userDither = clampFloat(options.pngDither, 0, 1);

  const meta = await sharp(input, { failOn: 'none' }).metadata();
  const pixels = (meta.width ?? 0) * (meta.height ?? 0);
  const isIconLike = pixels > 0 && pixels <= ICON_PIXEL_LIMIT;

  const candidates: Array<Record<string, unknown>> = [];

  if (isIconLike) {
    // Flat icons: dither=0 keeps edges crisp and usually shrinks a lot.
    candidates.push({
      quality,
      compressionLevel: 9,
      effort,
      palette: true,
      colours: 256,
      dither: 0,
    });
    // Milder alternate at same quality with light dither if user asked for it
    if (userDither > 0) {
      candidates.push({
        quality,
        compressionLevel: 9,
        effort,
        palette: true,
        colours: 256,
        dither: userDither,
      });
    }
  } else {
    // Large images: keep configured quality; dither reduces posterization.
    const dither = userDither > 0 ? userDither : 1;
    candidates.push({
      quality,
      compressionLevel: 9,
      effort,
      palette: true,
      colours: 256,
      dither,
    });
  }

  // Lossless zlib-only: never hurts quality; use if smaller than palette result.
  candidates.push({ compressionLevel: 9, effort, palette: false });

  return pickSmallest(
    candidates.map((opts) => sharp(input, { failOn: 'none' }).rotate().png(opts as never).toBuffer()),
  );
}

async function compressJpeg(
  sharp: SharpFactory,
  input: Buffer,
  options: CompressOptions,
): Promise<Buffer> {
  const quality = clamp(options.quality, 1, 100);
  // Single pass at configured quality — do not drop quality to chase smaller size.
  return sharp(input, { failOn: 'none' })
    .rotate()
    .jpeg({
      quality,
      mozjpeg: true,
      progressive: true,
      optimizeScans: true,
      trellisQuantisation: true,
      overshootDeringing: true,
      quantisationTable: 3,
    })
    .toBuffer();
}

async function compressWebp(
  sharp: SharpFactory,
  input: Buffer,
  options: CompressOptions,
): Promise<Buffer> {
  const quality = clamp(options.quality, 1, 100);
  return sharp(input, { failOn: 'none' })
    .rotate()
    .webp({
      quality,
      effort: 6,
      smartSubsample: true,
    })
    .toBuffer();
}

async function pickSmallest(jobs: Array<Promise<Buffer>>): Promise<Buffer> {
  const buffers = await Promise.all(jobs);
  let best = buffers[0];
  for (let i = 1; i < buffers.length; i++) {
    if (buffers[i].byteLength < best.byteLength) {
      best = buffers[i];
    }
  }
  return best;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(n)));
}

function clampFloat(n: number, min: number, max: number): number {
  if (Number.isNaN(n)) {
    return min;
  }
  return Math.min(max, Math.max(min, n));
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
