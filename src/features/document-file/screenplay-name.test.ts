import { expect, test } from "vitest";

import { screenplayName } from "./screenplay-name";

test.each([
  ["C:\\Kịch bản\\Mưa Đêm ở Huế.scrx", "Mưa Đêm ở Huế"],
  ["\\\\may-chu\\chung\\Mưa.SCRX", "Mưa"],
  ["/Users/an/Mưa Đêm ở Huế.scrx", "Mưa Đêm ở Huế"],
  ["/Users/an/Sáng\\Tối.scrx", "Sáng\\Tối"],
  ["C:\\Tập 1. Mưa.scrx", "Tập 1. Mưa"],
  ["C:\\Tập 1. Mưa", "Tập 1. Mưa"],
  ["C:\\.scrx", ".scrx"],
  ["/a/Huế.scrx".normalize("NFD"), "Huế".normalize("NFD")],
])("%j is named %j", (path, expected) => {
  expect(screenplayName(path)).toBe(expected);
});
