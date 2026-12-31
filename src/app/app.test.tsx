import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

import { App } from "./app";

test("the window starts empty", () => {
  expect(renderToStaticMarkup(<App />)).toBe("<main></main>");
});
