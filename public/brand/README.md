# PackPulse Brand Assets

## Logo source

| File | Description |
|------|-------------|
| `logo.svg` | Square icon — primary source for PNG exports |
| `logo-wordmark.svg` | Icon + "PackPulse" logotype (horizontal layout) |

The square icon SVG is also mirrored as `/public/favicon.svg` for browser tabs.

## Brand colours

| Token | Hex | Usage |
|-------|-----|-------|
| Green | `#00FF88` | Primary brand / icon background |
| Dark  | `#060608` | Icon letter / page background |
| Text  | `#f0f0f0` | Light body copy |

## Exported PNG sizes

| File | Size |
|------|------|
| `logo-32.png`   | 32 × 32 px  |
| `logo-64.png`   | 64 × 64 px  |
| `logo-128.png`  | 128 × 128 px |
| `logo-256.png`  | 256 × 256 px |
| `logo-512.png`  | 512 × 512 px |
| `logo-1024.png` | 1024 × 1024 px |

## How to regenerate exports

```bash
# From the repository root
npm run brand:export
# or with bun
bun run brand:export
```

The script lives at `scripts/export-logo.js` and requires
[sharp](https://sharp.pixelplumbing.com/) (`npm install --save-dev sharp`).

## Changing the logo

1. Edit `public/brand/logo.svg` (the canonical source).
2. Run `npm run brand:export` to regenerate all PNG sizes.
3. Commit both the updated SVG and the regenerated PNGs.
