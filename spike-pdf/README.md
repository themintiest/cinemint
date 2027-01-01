# PDF spike

Throwaway code that checks whether TypeScript can calculate screenplay pages and Typst can draw them. It is never merged.

Run in this folder, on 64-bit Windows with Node 24 or 26 and pnpm:

```
pnpm install --ignore-workspace
pnpm typst          # downloads Typst 0.15.1 into .typst/, nothing system-wide
pnpm pdf            # out/sample.pdf, 6 scenes, 5 pages
pnpm pdf --scenes 122   # about 100 pages
pnpm print-fonts    # downloads FreeMono and Cousine with their licenses into .fonts/
pnpm print-samples  # out/print-samples.pdf, 6 pages for paper; see PRINTING.md
pnpm check          # types and tests
pnpm export         # the page-break sample in Courier New and Cinemint Mono: A4 and Letter at 11, 12 and 14pt
pnpm check:pages    # reads those twelve PDFs back: rules of spec 6.3, copied text, fonts, same pages in both
pnpm check:limits   # lines of 25, 35 and 60 characters at 12pt, in the PDF and in Edge
```

The sample is made up in `src/sample.ts` and is the same on every run. The font is Cinemint Mono from `assets/fonts/cinemint-mono/`, under the license in its `OFL.txt`.

The page-break sample is in `src/break-situations.ts`. `checks/` does not use the layout code: it works out every line, row, generated text and page-break rule by itself from the screenplay. It reads the finished PDF with pdf.js (`pdfjs-dist`, Apache-2.0) for the text, the positions and the number of pages. The export also writes `out/<name>.layout.json`, with the element ID, text range and row of each line. The checks compare it with their own lines, and use it for blank lines and blank pages, which a PDF does not show.

`checks/wrong-layouts.test.ts` lays out the same text correctly and wrongly, and shows that each rule is caught; only there is the layout code used. Special cases of the page-break rules are tested in `src/paginate.test.ts`.

`checks/check-text.ts` compares the text that PDFium (`@hyzyla/pdfium`, MIT) copies from each PDF with the screenplay, in NFC. pdf.js is the second reader. `checks/check-fonts.ts` compares the outline of each letter in the PDF with the font file. `checks/compare-pdfs.ts` compares the PDFs of the two fonts. `checks/wrong-text.test.ts` shows that all three fail on wrong PDFs, and that a font whose `fsType` forbids embedding stops the export; its changed copy of Cinemint Mono is in the temporary folder only.

Four more things that PDFium copies differently, although the PDF is right and pdf.js finds the visible text in its place. `compareText` reports them as problems; the sample has none of them:

- A hyphen right after a word at the end of a line becomes U+FFFE, and the next line is joined to it. An invisible space after it does not help.
- Several spaces in a row become one.
- Where all lines of a page are short, a right scene number of one digit gets a line of its own.
- In Courier New, a non-breaking space can become a normal one. The font has one glyph for both, and PDFium does not use the `ActualText` with which the PDF tells them apart.

The exports and the print samples use Courier New from the Windows fonts folder. It is never copied or committed, and neither are the PDFs, which embed it. FreeMono is GPL-3.0-or-later with an exception for embedding, and Cousine is OFL-1.1.
