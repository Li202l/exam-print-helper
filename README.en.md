# 试卷打印助手 · Print preparation for teachers

[Download](https://github.com/Li202l/exam-print-helper/releases/tag/v0.4.2) · [中文手册](README.md) · [Release notes](CHANGELOG.md)

A local print preparation tool for teachers. Open **试卷打印助手.html** in a current desktop Edge or Chrome browser. The single file includes the Chinese interface and manual, demo worksheet, PDF libraries, fonts and notices. No server or account is required.

## Preparing a batch

1. **打开文件** opens one or more PDFs or JPEG/PNG images. Consecutive images form one paper. **整理** lets you append files, reorder papers, rotate, move or remove pages.
2. Choose **单页** for one page per side, **拆分** for two or three columns, or **拼版** for two pages side by side. Booklet imposition is not supported. Match the dimensions to your actual stock.
3. **分卷补白防串页** adds a blank after each odd-length paper after layout. Disable the printer's blank-page skipping. Use **正反对照** to compare both sides of each sheet. Click either preview for a closer look.
4. Use **双面测试页** to test one duplex sheet. If the back is upside down and changing the driver is impractical, choose the direction of the printed arrow in the result dialog. This sets **背面倒置纠正** for even pages according to the test rotation. Leave the driver unchanged. Start at page 1 with one page per side.
5. **导出 PDF** exports the result. **打印** renders pages for the browser print dialog. Enter a page number in the bottom toolbar to jump to it. Direct printing checks orientation, paper size and the render budget first. It uses 144–220 dpi, offers PDF export for larger jobs, and can be cancelled while pages are being prepared.

Opt in to reuse a calibration in the current window before choosing the back arrow direction. Reuse pauses if sheet sizes or orientations differ. Clear the calibration when changing printers or driver settings. If the printer skips blanks, try labeling automatically inserted padding pages and check one set first.

**PDF 兼容模式** converts pages to static images before layout so supported printable marks and saved form appearances can be included. Check the result before printing. Grayscale cleanup rasterizes the whole output and may erase faint marks. Cropping does not redact content. Use ordinary unencrypted documents you are authorized to handle. Signatures, layers, annotations and forms may not carry over.

## Development

With Node.js 24, run `npm ci --ignore-scripts --omit=optional`, `npx playwright install chromium` and `npm run check`. To test an installed Windows Edge instead, set `EXAM_PRINT_EDGE` to its executable path. Run `npm run build` for the standalone document only. This beta has been tested offline in Edge on Windows. Physical printers have yet to be tested.

## License

Released under the [MIT License](LICENSE). PDF.js, pdf-lib, fonts and other bundled components retain their own licenses. See **使用手册 → 开源许可** for the full notices.
