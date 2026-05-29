import test from "node:test";
import assert from "node:assert/strict";
import { buildCodexArgs, buildCodexSpawn, getCodexBin } from "../codex-runner.js";

test("getCodexBin uses the Windows command shim on Windows", () => {
  const bin = getCodexBin("win32");

  assert.equal(bin, "codex.cmd");
});

test("getCodexBin uses codex on non-Windows platforms", () => {
  const bin = getCodexBin("linux");

  assert.equal(bin, "codex");
});

test("buildCodexSpawn runs Codex through node on Windows to preserve UTF-8 args", () => {
  const spawnConfig = buildCodexSpawn(["exec", "你好"], "win32", {
    APPDATA: "C:\\Users\\V\\AppData\\Roaming",
  });

  assert.equal(spawnConfig.bin, "node");
  assert.deepEqual(spawnConfig.args, [
    "C:\\Users\\V\\AppData\\Roaming\\npm\\node_modules\\@openai\\codex\\bin\\codex.js",
    "exec",
    "你好",
  ]);
});

test("buildCodexSpawn uses codex directly on non-Windows platforms", () => {
  const spawnConfig = buildCodexSpawn(["exec", "hello"], "linux");

  assert.equal(spawnConfig.bin, "codex");
  assert.deepEqual(spawnConfig.args, ["exec", "hello"]);
});

test("buildCodexArgs creates non-interactive exec args for API use", () => {
  const args = buildCodexArgs({
    prompt: "Reply with exactly: OK",
    sandbox: "read-only",
  });

  assert.deepEqual(args, [
    "exec",
    "--color",
    "never",
    "--sandbox",
    "read-only",
    "--skip-git-repo-check",
    "--ephemeral",
    "Reply with exactly: OK",
  ]);
});
