# PixSqueeze

**English** | [中文](./README.md)

Local image compression for VS Code / Cursor. Right-click PNG / JPEG / WebP in the Explorer to compress — **no API key, no monthly quota**.

Powered by [sharp](https://sharp.pixelplumbing.com/) (libvips). Results are close to TinyPNG, fully offline.

**Repository:** [https://github.com/xuhuibin0718/PixSqueeze](https://github.com/xuhuibin0718/PixSqueeze)

## Features

- Right-click a single image → **Compress Image**
- Right-click a folder → **Compress Images in Folder** (recursive)
- Multi-select files supported
- Overwrite originals by default; or write alongside as `*.min.ext`
- Skip when compressed output is larger (optional)

## Install

- Search **PixSqueeze** on [Open VSX](https://open-vsx.org/)
- Or install from a `.vsix`: **Extensions → … → Install from VSIX…**

## Development

```bash
git clone https://github.com/xuhuibin0718/PixSqueeze.git
cd PixSqueeze
npm install
npm run compile
```

Open the project in Cursor / VS Code, press `F5` (Run Extension), and try it in the Extension Development Host.

## Settings

| Setting | Default | Description |
|---------|---------|-------------|
| `pixSqueeze.quality` | `80` | JPEG / WebP / PNG quality |
| `pixSqueeze.pngEffort` | `10` | PNG compression effort 1–10 |
| `pixSqueeze.pngDither` | `0` | PNG dither (0 = auto) |
| `pixSqueeze.overwrite` | `true` | Overwrite original files |
| `pixSqueeze.skipIfLarger` | `true` | Keep original if output is larger |

## Package

```bash
npm run package
```

Then in Cursor / VS Code:

**Extensions → … → Install from VSIX…**

## Notes

- Processing is local; images are never uploaded
- Lossy compression; usually visually near-lossless
- Not identical to TinyPNG (different algorithms), but size reduction is often similar

## Support the author

If PixSqueeze helps you, a coffee is appreciated ☕

| WeChat | Alipay |
|:------:|:------:|
| <img src="https://raw.githubusercontent.com/xuhuibin0718/PixSqueeze/main/images/wx.jpg" width="200" alt="WeChat tip QR" /> | <img src="https://raw.githubusercontent.com/xuhuibin0718/PixSqueeze/main/images/zfb.jpg" width="200" alt="Alipay tip QR" /> |

## License

[MIT](./LICENSE)
