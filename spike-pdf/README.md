# PDF spike

Throwaway code that checks whether TypeScript can calculate screenplay pages and Typst can draw them. It is never merged.

Run in this folder, on 64-bit Windows with Node 24 or 26 and pnpm:

```
pnpm install --ignore-workspace
pnpm typst          # downloads Typst 0.15.1 into .typst/, nothing system-wide
pnpm pdf            # out/sample.pdf, 6 scenes, 5 pages
pnpm pdf --scenes 122   # about 100 pages
pnpm export         # the page-break sample: A4 and Letter at 11, 12 and 14pt, about 100 pages each
pnpm check:pages    # reads those six PDFs back and checks every rule of spec 6.3
pnpm check          # types and tests, including layouts that are wrong on purpose
```

The sample is made up in `src/sample.ts` and is the same on every run. The page-break sample is in `src/break-situations.ts`.

`checks/` does not use the layout code. It reads the finished PDF with pdf.js (`pdfjs-dist`, Apache-2.0) and compares it with the screenplay. `checks/wrong-layouts.test.ts` lays out the same text correctly and wrongly, and shows that each rule is caught; only there is the layout code used.

Cases that spec 6.3 leaves open are marked `OPEN` in `src/blocks.ts` and `src/paginate.ts`, and tested in `src/paginate.test.ts`.

The font is Cinemint Mono from `assets/fonts/cinemint-mono/`, under the license in its `OFL.txt`.
