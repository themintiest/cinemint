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
```

The sample is made up in `src/sample.ts` and is the same on every run. Page-break rules are not applied yet: pages are filled to the last line. The font is Cinemint Mono from `assets/fonts/cinemint-mono/`, under the license in its `OFL.txt`.

The print samples also use Courier New from the Windows fonts folder. It is never copied or committed. FreeMono is GPL-3.0-or-later with an exception for embedding, and Cousine is OFL-1.1.
