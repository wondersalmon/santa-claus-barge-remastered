// Круглые токены: круглая обрезка картинки и цветная рамка запекаются при сборке (динамическое кольцо Foundry на 14.371 не отрисовывается).
import { mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const SIZE = 384;
const BORDER = 10;

// crop: доли исходной картинки {x, y, size}: токен берётся с лица, а не со всей фигуры
export async function bakeToken(src, dst, color, crop = null) {
  await mkdir(path.dirname(dst), { recursive: true });
  const r = SIZE / 2;
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}"><circle cx="${r}" cy="${r}" r="${r - 1}" fill="#fff"/></svg>`
  );
  const ring = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}"><circle cx="${r}" cy="${r}" r="${r - BORDER / 2 - 1}" fill="none" stroke="#14213a" stroke-width="${BORDER + 4}"/><circle cx="${r}" cy="${r}" r="${r - BORDER / 2 - 1}" fill="none" stroke="${color}" stroke-width="${BORDER}"/></svg>`
  );
  let image = sharp(src);
  if (crop) {
    const meta = await sharp(src).metadata();
    const side = Math.round(Math.min(meta.width, meta.height) * crop.size);
    image = image.extract({
      left: Math.round(meta.width * crop.x),
      top: Math.round(meta.height * crop.y),
      width: side,
      height: side
    });
  }
  const photo = await image
    .resize(SIZE, SIZE, { fit: "cover", position: "centre" })
    .ensureAlpha()
    .toBuffer();
  await sharp(photo)
    .composite([{ input: mask, blend: "dest-in" }, { input: ring }])
    .webp({ quality: 88 })
    .toFile(dst);
}
