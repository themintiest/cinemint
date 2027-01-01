# Cinemint

A simple desktop app for writing screenplays, built to work well with Vietnamese.

**Status: early development.** There is nothing to install yet.

## What it aims to be

- **Fast to write in.** Enter, Tab and autocomplete carry you through a scene, and the format takes care of itself.
- **Yours.** It works offline, and each screenplay is one file on your computer.
- **Safe.** A crash or a full disk should not cost you a draft.
- **Ready to share.** Export to PDF, Fountain and Final Draft (`.fdx`).
- **At home in Vietnamese.** Telex and VNI typing, and an interface in Vietnamese and English.

The first version targets Windows 10 (22H2) or newer and macOS 15 or newer. Linux builds will be experimental.

## Development

Built with Tauri 2, React and TypeScript.

You need Node.js 24, or 26 or newer, [pnpm](https://pnpm.io/installation), and Rust with the other [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system. `pnpm check` also needs [cargo-deny](https://embarkstudios.github.io/cargo-deny/): `cargo install --locked cargo-deny`.

```sh
pnpm install       # install the frontend dependencies
pnpm test:browsers # install the browsers for the tests, once
pnpm app:dev       # start the app in development
pnpm check         # run every check
pnpm app:build     # build the app and its installer
```

The installer is written to `src-tauri/target/release/bundle/`.

## License

Cinemint is free software under the GNU General Public License, version 3 or any later version (`GPL-3.0-or-later`). See [LICENSE](LICENSE).

The bundled font Cinemint Mono has its own license, the SIL Open Font License 1.1, in [assets/fonts/cinemint-mono](assets/fonts/cinemint-mono/OFL.txt).

Final Draft is a trademark of its owner. Cinemint is not affiliated with it.
