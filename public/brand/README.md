# Packpuse Brand Assets

This directory contains the Packpuse logo in multiple formats and sizes.

## Source Logo

The source-of-truth logo is an **SVG** file:

| File | Description |
|------|-------------|
| `logo.svg` | Square icon — green rounded square with the letter "P" (used as app icon / favicon) |
| `logo-full.svg` | Wide lockup — icon + "Packpuse" wordmark side-by-side |

The original favicon lives at [`/public/favicon.svg`](../favicon.svg) and matches the `logo.svg` design.

## PNG Exports

Pre-generated PNG exports (square icon) at standard sizes:

| File | Size |
|------|------|
| `logo-32.png` | 32 × 32 px |
| `logo-64.png` | 64 × 64 px |
| `logo-128.png` | 128 × 128 px |
| `logo-256.png` | 256 × 256 px |
| `logo-512.png` | 512 × 512 px |
| `logo-1024.png` | 1024 × 1024 px |

## How to Regenerate PNGs

Run the generation script from the repository root:

```bash
npm run generate:logos
```

This executes [`scripts/generate-logos.ts`](../../scripts/generate-logos.ts) using **tsx** and **sharp**.
It reads `public/brand/logo.svg` and writes all PNG sizes to this directory.

### Requirements

- Node.js ≥ 18
- Dependencies are installed automatically via `npm install`

## Brand Colours

| Name | Hex |
|------|-----|
| Packpuse Green | `#00FF88` |
| Background / Text on icon | `#000000` |
