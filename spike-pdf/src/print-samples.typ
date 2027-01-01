// Like page.typ, but each page has its own font and a bar for checking the print size.
#let samples = json("/out/print-samples.json")

#set text(
  fallback: false,
  hyphenate: false,
  kerning: false,
  ligatures: false,
  top-edge: "baseline",
  bottom-edge: "baseline",
)

#let draw-span(span) = {
  let has(mark) = mark in span.marks
  text(
    weight: if has("bold") { "bold" } else { "regular" },
    style: if has("italic") { "italic" } else { "normal" },
    span.text,
  )
}

// 10 cm between the outer edges of the two end marks, in the bottom margin.
#let scale-bar(left-edge, page-height) = {
  let y = page-height - 36pt
  place(top + left, dx: left-edge, dy: y, rect(width: 100mm, height: 0.5pt, fill: black))
  for x in (0mm, 100mm - 0.5pt) {
    place(top + left, dx: left-edge + x, dy: y - 4pt, rect(width: 0.5pt, height: 8.5pt, fill: black))
  }
  place(top + left, dx: left-edge + 100mm + 6pt, dy: y + 4pt, samples.scaleBarText)
}

#for (index, drawing) in samples.drawings.enumerate() {
  if index > 0 { pagebreak() }
  set page(width: drawing.widthPt * 1pt, height: drawing.heightPt * 1pt, margin: 0pt)
  set text(font: drawing.fontFamily, size: drawing.fontSizePt * 1pt)
  for line in drawing.pages.first() {
    place(
      top + left,
      dx: line.xPt * 1pt,
      dy: line.baselinePt * 1pt,
      box(width: line.widthPt * 1pt, line.spans.map(draw-span).join()),
    )
  }
  scale-bar(108pt, drawing.heightPt * 1pt)
}
