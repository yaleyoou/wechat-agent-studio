import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// Check executable paths, not command lines (which may include our own app argument).
export function assertAppStopped(bundle) {
  const prefix = `${path.resolve(bundle)}/Contents/`;
  const processes = execFileSync("/bin/ps", ["-axww", "-o", "comm="], { encoding: "utf8" });
  if (processes.split("\n").some((name) => name.trimStart().startsWith(prefix))) {
    throw new Error(`${bundle} is running. Wait for tasks to finish and quit normally before installing.`);
  }
}

export function installSignedApp(source, destination) {
  if (path.resolve(source) === path.resolve(destination)) throw new Error("Expected a separate staged build");
  assertAppStopped(destination);
  const dir = fs.mkdtempSync(path.join(path.dirname(destination), ".studio-install-"));
  const staged = path.join(dir, path.basename(destination));
  const backup = path.join(dir, "previous.app");
  try {
    execFileSync("/usr/bin/ditto", [source, staged]);
    execFileSync("/usr/bin/codesign", ["--verify", "--deep", "--strict", staged]);
    // Never hot-swap ASAR: an existing process still uses offsets from its original header.
    assertAppStopped(destination);
    if (fs.existsSync(destination)) fs.renameSync(destination, backup);
    try {
      fs.renameSync(staged, destination);
    } catch (err) {
      if (fs.existsSync(backup)) fs.renameSync(backup, destination);
      throw err;
    }
    fs.rmSync(backup, { force: true, recursive: true });
  } finally {
    // Keep the backup for manual recovery if rollback itself failed.
    if (!fs.existsSync(backup)) fs.rmSync(dir, { force: true, recursive: true });
  }
}
