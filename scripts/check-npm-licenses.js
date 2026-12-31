// Fails when an installed npm package, direct or transitive, has a license that
// is not listed here. Rust crates are covered by src-tauri/deny.toml.
import { execSync } from "node:child_process";
import console from "node:console";
import process from "node:process";

// Packages that ship inside the app must be compatible with GPL-3.0-or-later.
const SHIPPED = ["MIT", "ISC", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0"];

// Tools that only run during development do not ship. MPL-2.0 is compatible with
// the GPL. The GNU license list does not mention BlueOak-1.0.0, a permissive license.
const DEVELOPMENT = [...SHIPPED, "MPL-2.0", "BlueOak-1.0.0"];

// Exceptions for one development package each, with the license they accept.
const DEVELOPMENT_EXCEPTIONS = {
  // Browser data, not code.
  "caniuse-lite": "CC-BY-4.0",
};

function listPackages(flags = "") {
  const output = execSync(`pnpm licenses list --json ${flags}`, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const packages = Object.values(JSON.parse(output)).flat();
  if (packages.length === 0) {
    throw new Error(`pnpm listed no packages ${flags}`);
  }
  return packages;
}

// Understands one license, or a list joined by only OR or only AND. Anything
// else, such as a missing license or a nested expression, is not allowed.
function isAllowed(license, allowed) {
  const expression = license.replace(/^\(([^()]*)\)$/, "$1");
  const isListed = (id) => allowed.includes(id);
  if (/[()]/.test(expression)) {
    return false;
  }
  return (
    expression.split(" OR ").some(isListed) ||
    expression.split(" AND ").every(isListed)
  );
}

const shipped = listPackages("--prod");
const all = listPackages();

const violations = [
  ...shipped
    .filter(({ license }) => !isAllowed(license, SHIPPED))
    .map((found) => ({ ...found, use: "ships in the app" })),
  ...all
    .filter(
      ({ name, license }) =>
        !isAllowed(license, DEVELOPMENT) &&
        !(
          Object.hasOwn(DEVELOPMENT_EXCEPTIONS, name) &&
          license === DEVELOPMENT_EXCEPTIONS[name]
        ),
    )
    .map((found) => ({ ...found, use: "installed" })),
];

for (const { name, versions, license, use } of violations) {
  console.error(
    `${name}@${versions.join(", ")}: license "${license}" is not allowed (${use})`,
  );
}
if (violations.length > 0) {
  process.exitCode = 1;
} else {
  console.log(`npm licenses ok: ${all.length} packages`);
}
