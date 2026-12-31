const TEST_FILE = "[.]test[.]tsx?$";

/** @type {import("dependency-cruiser").IConfiguration} */
export default {
  forbidden: [
    {
      name: "core-imports-nothing-outside",
      comment: "The rules of a screenplay stay plain TypeScript.",
      severity: "error",
      from: { path: "^src/core/", pathNot: TEST_FILE },
      to: { pathNot: "^src/core/" },
    },
    {
      name: "core-tests-import-only-core-and-vitest",
      comment: "Tests are the one place in core that needs a tool.",
      severity: "error",
      from: { path: `^src/core/.*${TEST_FILE}` },
      to: { pathNot: ["^src/core/", "(^|/)node_modules/vitest/"] },
    },
    {
      name: "features-stay-apart",
      comment: "A feature never imports another feature; app connects them.",
      severity: "error",
      from: { path: "^src/features/([^/]+)/" },
      to: { path: "^src/features/", pathNot: "^src/features/$1/" },
    },
    {
      name: "features-share-no-loose-files",
      comment: "A file beside the feature folders must not connect them.",
      severity: "error",
      from: { path: "^src/features/[^/]+$" },
      to: { path: "^src/features/" },
    },
    {
      name: "only-platform-imports-tauri",
      comment: "Tauri is used only behind a port.",
      severity: "error",
      from: { pathNot: "^src/platform/tauri/" },
      // Matches installed packages, names that could not be resolved, and
      // community plugins such as tauri-plugin-example-api.
      to: { path: "(^|/)(@tauri-apps/|tauri-plugin-)" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    // Also check imports that disappear when TypeScript compiles, such as `import type`.
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
  },
};
