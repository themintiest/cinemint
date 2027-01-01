// Lets tests call the file commands of src-tauri without a window. `pnpm test`
// builds the program that answers: src-tauri/examples/file_store_bridge.rs.
import { spawn } from "node:child_process";
import {
  mkdtemp,
  readdir,
  readFile,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { createInterface } from "node:readline";

const PROGRAM = path.join(
  process.env.CARGO_TARGET_DIR ?? "src-tauri/target",
  "debug/examples/file_store_bridge",
);

export function startFileStoreBridge() {
  const program = spawn(path.resolve(PROGRAM), {
    stdio: ["pipe", "pipe", "inherit"],
  });
  const waiting = [];
  const folders = [];
  let failure;

  function fail(error) {
    failure ??= error;
    for (const { reject } of waiting.splice(0)) reject(failure);
  }
  program.on("error", fail);
  program.stdin.on("error", fail);
  program.on("exit", (code) =>
    fail(new Error(`the file store bridge stopped with code ${code}`)),
  );
  createInterface({ input: program.stdout }).on("line", (line) => {
    const { resolve, reject } = waiting.shift();
    const answer = JSON.parse(line);
    if ("error" in answer) reject(answer.error);
    else resolve(answer.ok);
  });

  /** The program answers in the order of the requests. */
  function send(request) {
    return new Promise((resolve, reject) => {
      if (failure) return reject(failure);
      waiting.push({ resolve, reject });
      program.stdin.write(`${JSON.stringify(request)}\n`);
    });
  }

  return {
    invoke: (command, args) => send({ command, arguments: args }),
    choose: (file) => send({ allow: file }),
    async createFolder() {
      const folder = await mkdtemp(path.join(tmpdir(), "cinemint-test-"));
      folders.push(folder);
      const pathOf = (name) => path.join(folder, name);
      return {
        path: pathOf,
        put: (name, content) => writeFile(pathOf(name), content),
        get: (name) =>
          readFile(pathOf(name), "utf8").catch((error) => {
            if (error.code === "ENOENT") return null;
            throw error;
          }),
        remove: (name) => unlink(pathOf(name)),
        names: () => readdir(folder),
      };
    },
    async removeFolders() {
      await Promise.all(
        folders.splice(0).map((folder) => rm(folder, { recursive: true })),
      );
    },
    stop: () => program.stdin.end(),
  };
}
