import test from "node:test";
import assert from "node:assert/strict";
import { extractTokenCount } from "../token-usage.js";

test("extractTokenCount parses Codex CLI token usage", () => {
  const tokens = extractTokenCount({
    stdout: "OK\n",
    stderr: "codex\nOK\ntokens used\n22,415\n",
  });

  assert.equal(tokens, 22415);
});

test("extractTokenCount returns zero when usage is unavailable", () => {
  const tokens = extractTokenCount({ stdout: "done", stderr: "" });

  assert.equal(tokens, 0);
});
