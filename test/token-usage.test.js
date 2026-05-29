import test from "node:test";
import assert from "node:assert/strict";
import { extractModelName, extractTokenCount } from "../token-usage.js";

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

test("extractModelName parses Codex CLI model output", () => {
  const model = extractModelName({
    stdout: "",
    stderr: "provider: openai\nmodel: gpt-5.5\napproval: never\n",
  });

  assert.equal(model, "gpt-5.5");
});

test("extractModelName returns empty string when unavailable", () => {
  const model = extractModelName({ stdout: "done", stderr: "" });

  assert.equal(model, "");
});
