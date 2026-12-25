# Exam Print Helper

[Download](https://github.com/Li202l/exam-print-helper/releases/tag/v0.5.0) · [中文手册](README.md) · [Release notes](CHANGELOG.md)

Download the HTML file under **Assets** and open it in a recent version of Edge or Chrome on a computer. The app runs offline, with no installation or account required.

Use the globe in the toolbar to switch between English, Simplified Chinese and Traditional Chinese. The app follows the browser language by default, using English for non-Chinese locales. If local storage is available, it remembers your manual choice. Switching languages preserves imported files and layout settings. The sample, guide and duplex test sheet follow the interface language.

## Preparing a batch

1. **Open** opens one or more PDFs or JPEG/PNG images. Consecutive images form one paper. **Organize** lets you append files, reorder papers, rotate, move or remove pages.
2. Choose **Single** for one page per side, **Split** for two or three columns, or **2-up** for two pages side by side. Booklet imposition is not supported. Match the dimensions to your actual stock.
3. **Start each file on a new sheet** adds a blank after each odd-length paper after layout. Disable the printer's blank-page skipping. Use **Both sides** to compare both sides of each sheet. Click either preview for a closer look.
4. Use **Duplex test sheet** to test one duplex sheet. If the back is upside down and changing the driver is impractical, choose the direction of the printed arrow in the result dialog. This sets **Fix upside-down backs** for even pages according to the test rotation. Leave the driver unchanged. Start at page 1 with one page per side.
5. **Export PDF** exports the result. **Print** renders pages for the browser print dialog. Enter a page number in the bottom toolbar to jump to it. Direct printing checks orientation, paper size and the render budget first. It uses 144–220 dpi, offers PDF export for larger jobs, and can be cancelled while pages are being prepared.

Opt in to reuse a calibration in the current window before choosing the back arrow direction. Reuse pauses if sheet sizes or orientations differ. Clear the calibration when changing printers or driver settings. If the printer skips blanks, try labeling automatically inserted padding pages and check one set first.

**PDF compatibility** converts pages to static images before layout so supported printable marks and saved form appearances can be included. Check the result before printing. Grayscale cleanup rasterizes the whole output and may erase faint marks. Cropping does not redact content. Use ordinary unencrypted documents you are authorized to handle. Signatures, layers, annotations and forms may not carry over.

## Development

With Node.js 24, run `npm ci --ignore-scripts --omit=optional`, `npx playwright install chromium` and `npm run check`. To test an installed Windows Edge instead, set `EXAM_PRINT_EDGE` to its executable path. Run `npm run build` for the standalone document only. This beta has been tested offline in Edge on Windows. Physical printers have yet to be tested.

## License

Released under the [MIT License](LICENSE). PDF.js, pdf-lib, fonts and other bundled components retain their own licenses. See **Guide → Licenses** for the full notices.
