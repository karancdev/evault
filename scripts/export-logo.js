#!/usr/bin/env node
/**
 * scripts/export-logo.js
 *
 * Exports public/brand/logo.svg → PNG files at multiple sizes.
 * Run: node scripts/export-logo.js
 *
 * Requires: sharp  (npm install --save-dev sharp)
 */

import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import sharp from "sharp";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

const SOURCE_SVG = resolve(ROOT, "public", "brand", "logo.svg");
const OUT_DIR = resolve(ROOT, "public", "brand");

/** Sizes to export (px, square) */
const SIZES = [32, 64, 128, 256, 512, 1024];

async function main() {
  const svg = readFileSync(SOURCE_SVG);

  for (const size of SIZES) {
    const outPath = resolve(OUT_DIR, `logo-${size}.png`);
    await sharp(svg)
      .resize(size, size, {
        // logo.svg has a square viewBox (100×100), so all fit modes are
        // equivalent here. Using 'contain' with a background ensures the
        // icon stays intact if the source SVG is ever changed to non-square.
        fit: "contain",
        background: { r: 0, g: 255, b: 136, alpha: 1 },
      })
      .png({ compressionLevel: 9 })
      .toFile(outPath);
    console.log(`✓  ${outPath} (${size}×${size})`);
  }

  console.log(`\nDone — ${SIZES.length} files written to ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
