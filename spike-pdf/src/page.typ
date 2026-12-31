// Draws what the TypeScript layout calculated. Screenplay text arrives as JSON
// strings and never becomes Typst source.
#let drawing = json(sys.inputs.drawing)

#set page(width: drawing.widthPt * 1pt, height: drawing.heightPt * 1pt, margin: 0pt)
#set text(
  font: drawing.fontFamily,
  size: drawing.fontSizePt * 1pt,
  fallback: false,
  hyphenate: false,
  kerning: false,
  ligatures: false,
  // Puts the baseline, not the top of the letters, at the given position.
  top-edge: "baseline",
  bottom-edge: "baseline",
)

#let draw-span(span) = {
  let has(mark) = mark in span.marks
  let body = text(
    weight: if has("bold") { "bold" } else { "regular" },
    style: if has("italic") { "italic" } else { "normal" },
    span.text,
  )
  if has("underline") { body = underline(evade: false, body) }
  if has("strikethrough") { body = strike(body) }
  body
}

#for (index, texts) in drawing.pages.enumerate() {
  if index > 0 { pagebreak() }
  for line in texts {
    place(
      top + left,
      dx: line.xPt * 1pt,
      dy: line.baselinePt * 1pt,
      box(width: line.widthPt * 1pt, line.spans.map(draw-span).join()),
    )
  }
}
