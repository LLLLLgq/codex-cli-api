import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../server.js";
import { MemoryConversationStore } from "../conversation-store.js";

test("conversation API requires bearer token", async () => {
  const app = createApp({
    codexApiToken: "secret",
    conversationStore: new MemoryConversationStore(),
  });

  const response = await request(app).get("/api/conversations");

  assert.equal(response.status, 401);
  assert.deepEqual(response.body, { error: "Unauthorized" });
});

test("conversation API creates and lists conversations", async () => {
  const app = createApp({
    codexApiToken: "secret",
    conversationStore: new MemoryConversationStore(),
  });

  const createResponse = await request(app)
    .post("/api/conversations")
    .set("Authorization", "Bearer secret")
    .send({ title: "My run" });
  const listResponse = await request(app)
    .get("/api/conversations")
    .set("Authorization", "Bearer secret");

  assert.equal(createResponse.status, 201);
  assert.equal(createResponse.body.title, "My run");
  assert.deepEqual(listResponse.body.conversations, [
    {
      id: createResponse.body.id,
      title: "My run",
      createdAt: createResponse.body.createdAt,
      updatedAt: createResponse.body.updatedAt,
      messageCount: 0,
      totalTokens: 0,
      user: "default",
    },
  ]);
});

test("conversation API sends a prompt and stores the reply", async () => {
  const app = createApp({
    codexApiToken: "secret",
    conversationStore: new MemoryConversationStore(),
    codexRunner: async (input) => ({
      stdout: `answer for ${input.prompt}`,
      stderr: "model: gpt-5.5\ntokens used\n1,234\n",
      exitCode: 0,
      timedOut: false,
    }),
  });

  const createResponse = await request(app)
    .post("/api/conversations")
    .set("Authorization", "Bearer secret")
    .send({});
  const conversationId = createResponse.body.id;

  const sendResponse = await request(app)
    .post(`/api/conversations/${conversationId}/messages`)
    .set("Authorization", "Bearer secret")
    .send({ prompt: "hello", sandbox: "read-only" });
  const getResponse = await request(app)
    .get(`/api/conversations/${conversationId}`)
    .set("Authorization", "Bearer secret");

  assert.equal(sendResponse.status, 200);
  assert.equal(sendResponse.body.conversation.messages.length, 2);
  assert.deepEqual(
    getResponse.body.conversation.messages.map((message) => ({
      role: message.role,
      content: message.content,
      tokenCount: message.tokenCount ?? 0,
      model: message.model ?? "",
    })),
    [
      { role: "user", content: "hello", tokenCount: 0, model: "" },
      {
        role: "assistant",
        content: "answer for hello",
        tokenCount: 1234,
        model: "gpt-5.5",
      },
    ],
  );
  assert.equal(sendResponse.body.conversation.totalTokens, 1234);
});

test("conversation API deletes conversations", async () => {
  const app = createApp({
    codexApiToken: "secret",
    conversationStore: new MemoryConversationStore(),
  });

  const createResponse = await request(app)
    .post("/api/conversations")
    .set("Authorization", "Bearer secret")
    .send({ title: "Delete me" });
  const deleteResponse = await request(app)
    .delete(`/api/conversations/${createResponse.body.id}`)
    .set("Authorization", "Bearer secret");
  const listResponse = await request(app)
    .get("/api/conversations")
    .set("Authorization", "Bearer secret");

  assert.equal(deleteResponse.status, 204);
  assert.deepEqual(listResponse.body.conversations, []);
});

test("conversation store derives token totals from legacy message metadata", async () => {
  const store = new MemoryConversationStore([
    {
      id: "legacy",
      title: "Legacy",
      createdAt: "2026-05-29T02:00:00.000Z",
      updatedAt: "2026-05-29T02:00:00.000Z",
      messages: [
        {
          id: "assistant-1",
          role: "assistant",
          content: "old",
          createdAt: "2026-05-29T02:00:00.000Z",
          meta: {
            stdout: "old",
            stderr: "tokens used\n10,424\n",
          },
        },
      ],
    },
  ]);

  const [summary] = await store.list();
  const detail = await store.get("legacy");

  assert.equal(summary.totalTokens, 10424);
  assert.equal(detail.totalTokens, 10424);
  assert.equal(detail.messages[0].tokenCount, 10424);
  assert.equal(summary.user, "default");
  assert.equal(detail.user, "default");
});
