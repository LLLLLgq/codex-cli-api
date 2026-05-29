import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { MemoryConversationStore } from "../conversation-store.js";
import { createApp } from "../server.js";

test("GET / returns the API demo page", async () => {
  const app = createApp();

  const response = await request(app).get("/");

  assert.equal(response.status, 200);
  assert.match(response.headers["content-type"], /text\/html/);
  assert.match(response.text, /Codex CLI API Demo/);
});

test("GET /health returns ok", async () => {
  const app = createApp();

  const response = await request(app).get("/health");

  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { ok: true });
});

test("POST /chat reports missing API key", async () => {
  const app = createApp({ apiKey: "" });

  const response = await request(app)
    .post("/chat")
    .send({ message: "hello" });

  assert.equal(response.status, 503);
  assert.deepEqual(response.body, {
    error: "OPENAI_API_KEY is not configured",
  });
});

test("POST /codex reports missing wrapper token", async () => {
  const app = createApp({ codexApiToken: "" });

  const response = await request(app)
    .post("/codex")
    .send({ prompt: "list files" });

  assert.equal(response.status, 503);
  assert.deepEqual(response.body, {
    error: "CODEX_API_TOKEN is not configured",
  });
});

test("POST /codex requires bearer token", async () => {
  const app = createApp({ codexApiToken: "secret" });

  const response = await request(app)
    .post("/codex")
    .send({ prompt: "list files" });

  assert.equal(response.status, 401);
  assert.deepEqual(response.body, { error: "Unauthorized" });
});

test("POST /codex requires a prompt", async () => {
  const app = createApp({ codexApiToken: "secret" });

  const response = await request(app)
    .post("/codex")
    .set("Authorization", "Bearer secret")
    .send({});

  assert.equal(response.status, 400);
  assert.deepEqual(response.body, { error: "prompt is required" });
});

test("POST /codex runs Codex through the configured runner", async () => {
  const calls = [];
  const app = createApp({
    codexApiToken: "secret",
    codexRunner: async (input) => {
      calls.push(input);
      return {
        stdout: "done",
        stderr: "",
        exitCode: 0,
        timedOut: false,
      };
    },
  });

  const response = await request(app)
    .post("/codex")
    .set("Authorization", "Bearer secret")
    .send({
      prompt: "summarize this project",
      model: "gpt-5.5",
      sandbox: "read-only",
    });

  assert.equal(response.status, 200);
  assert.deepEqual(response.body, {
    stdout: "done",
    stderr: "",
    exitCode: 0,
    timedOut: false,
  });
  assert.deepEqual(calls, [
    {
      prompt: "summarize this project",
      model: "gpt-5.5",
      sandbox: "read-only",
    },
  ]);
});

test("POST /codex records external API calls in the conversation store", async () => {
  const conversationStore = new MemoryConversationStore();
  const app = createApp({
    codexApiToken: "secret",
    conversationStore,
    now: () => new Date("2026-05-29T10:05:00+08:00"),
    codexRunner: async (input) => ({
      stdout: `answer for ${input.prompt}`,
      stderr: "model: gpt-5.5\ntokens used\n2,468\n",
      exitCode: 0,
      timedOut: false,
    }),
  });

  const response = await request(app)
    .post("/codex")
    .set("Authorization", "Bearer secret")
    .send({ prompt: "external request", sandbox: "read-only" });
  const conversations = await conversationStore.list();
  const conversation = await conversationStore.get(conversations[0].id);

  assert.equal(response.status, 200);
  assert.equal(conversation.title, "API Calls 2026-05-29 10:00");
  assert.equal(conversation.user, "default");
  assert.deepEqual(
    conversation.messages.map((message) => ({
      role: message.role,
      content: message.content,
      tokenCount: message.tokenCount ?? 0,
      model: message.model ?? "",
    })),
    [
      { role: "user", content: "external request", tokenCount: 0, model: "" },
      {
        role: "assistant",
        content: "answer for external request",
        tokenCount: 2468,
        model: "gpt-5.5",
      },
    ],
  );
  assert.equal(conversation.totalTokens, 2468);
});

test("POST /codex records external API calls under the requested user", async () => {
  const conversationStore = new MemoryConversationStore();
  const app = createApp({
    codexApiToken: "secret",
    conversationStore,
    now: () => new Date("2026-05-29T10:05:00+08:00"),
    codexRunner: async (input) => ({
      stdout: `answer for ${input.prompt}`,
      stderr: "tokens used\n100\n",
      exitCode: 0,
      timedOut: false,
    }),
  });

  await request(app)
    .post("/codex")
    .set("Authorization", "Bearer secret")
    .send({ user: "alice", prompt: "alice request", sandbox: "read-only" });
  await request(app)
    .post("/codex")
    .set("Authorization", "Bearer secret")
    .send({ prompt: "default request", sandbox: "read-only" });

  const conversations = await conversationStore.list();

  assert.deepEqual(
    conversations
      .map((conversation) => ({
        title: conversation.title,
        user: conversation.user,
        messageCount: conversation.messageCount,
        totalTokens: conversation.totalTokens,
      }))
      .sort((left, right) => left.user.localeCompare(right.user)),
    [
      {
        title: "API Calls 2026-05-29 10:00",
        user: "alice",
        messageCount: 2,
        totalTokens: 100,
      },
      {
        title: "API Calls 2026-05-29 10:00",
        user: "default",
        messageCount: 2,
        totalTokens: 100,
      },
    ],
  );
});

test("POST /codex opens a new external API conversation every half hour", async () => {
  const conversationStore = new MemoryConversationStore();
  const timestamps = [
    new Date("2026-05-29T10:05:00+08:00"),
    new Date("2026-05-29T10:25:00+08:00"),
    new Date("2026-05-29T10:35:00+08:00"),
  ];
  const app = createApp({
    codexApiToken: "secret",
    conversationStore,
    now: () => timestamps.shift(),
    codexRunner: async (input) => ({
      stdout: `answer for ${input.prompt}`,
      stderr: "",
      exitCode: 0,
      timedOut: false,
    }),
  });

  for (const prompt of ["first", "second", "third"]) {
    await request(app)
      .post("/codex")
      .set("Authorization", "Bearer secret")
      .send({ prompt, sandbox: "read-only" });
  }

  const conversations = await conversationStore.list();

  assert.deepEqual(
    conversations.map((conversation) => ({
      title: conversation.title,
      messageCount: conversation.messageCount,
    })),
    [
      { title: "API Calls 2026-05-29 10:30", messageCount: 2 },
      { title: "API Calls 2026-05-29 10:00", messageCount: 4 },
    ],
  );
});
