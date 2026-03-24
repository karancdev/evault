#!/usr/bin/env tsx
/**
 * generate-logos.ts
 *
 * Regenerates PNG exports of the Packpuse logo at multiple sizes from the
 * source SVG at public/brand/logo.svg.
 *
 * Usage:
 *   npm run generate:logos
 */

import { existsSync, mkdirSync, readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import sharp from "sharp";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const ROOT = join(__dirname, "..");
const BRAND_DIR = join(ROOT, "public", "brand");
const SOURCE_SVG = join(BRAND_DIR, "logo.svg");
const SIZES = [32, 64, 128, 256, 512, 1024] as const;

async function main() {
  if (!existsSync(SOURCE_SVG)) {
    console.error(`Source SVG not found: ${SOURCE_SVG}`);
    process.exit(1);
  }

  mkdirSync(BRAND_DIR, { recursive: true });

  const svgBuffer = readFileSync(SOURCE_SVG);
  console.log(`Source: ${SOURCE_SVG}`);
  console.log(`Output: ${BRAND_DIR}`);
  console.log("");

  for (const size of SIZES) {
    const outputPath = join(BRAND_DIR, `logo-${size}.png`);
    await sharp(svgBuffer)
      .resize(size, size)
      .png()
      .toFile(outputPath);
    console.log(`✓  logo-${size}.png  (${size}×${size})`);
  }

  console.log("\nDone! All PNG exports generated.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
