import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { extractTokenCount } from "./token-usage.js";

function nowIso() {
  return new Date().toISOString();
}

function summarize(conversation) {
  return {
    id: conversation.id,
    title: conversation.title,
    user: getConversationUser(conversation),
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    messageCount: conversation.messages.length,
    totalTokens: getTotalTokens(conversation),
  };
}

function normalizeUser(user) {
  if (typeof user !== "string") {
    return "default";
  }
  const normalized = user.trim();
  return normalized || "default";
}

function getConversationUser(conversation) {
  return normalizeUser(conversation.user);
}

function getTotalTokens(conversation) {
  return conversation.messages.reduce(
    (total, message) => total + getMessageTokenCount(message),
    0,
  );
}

function getMessageTokenCount(message) {
  const explicit = Number(message.tokenCount ?? 0);
  if (explicit > 0) {
    return explicit;
  }
  if (message.meta) {
    return extractTokenCount(message.meta);
  }
  return 0;
}

function withTotalTokens(conversation) {
  if (!conversation) {
    return null;
  }
  return {
    ...conversation,
    user: getConversationUser(conversation),
    messages: conversation.messages.map((message) => ({
      ...message,
      tokenCount: getMessageTokenCount(message),
    })),
    totalTokens: getTotalTokens(conversation),
  };
}

export class MemoryConversationStore {
  constructor(seed = []) {
    this.conversations = seed;
  }

  async list() {
    return [...this.conversations]
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map(summarize);
  }

  async create(title = "New conversation", user = "default") {
    const timestamp = nowIso();
    const conversation = {
      id: randomUUID(),
      title: title.trim() || "New conversation",
      user: normalizeUser(user),
      createdAt: timestamp,
      updatedAt: timestamp,
      messages: [],
    };
    this.conversations.push(conversation);
    await this.save();
    return withTotalTokens(conversation);
  }

  async get(id) {
    return withTotalTokens(
      this.conversations.find((conversation) => conversation.id === id) ?? null,
    );
  }

  async delete(id) {
    const originalLength = this.conversations.length;
    this.conversations = this.conversations.filter((conversation) => conversation.id !== id);
    const deleted = this.conversations.length !== originalLength;
    if (deleted) {
      await this.save();
    }
    return deleted;
  }

  async addMessage(id, message) {
    const conversation =
      this.conversations.find((candidate) => candidate.id === id) ?? null;
    if (!conversation) {
      return null;
    }

    const timestamp = nowIso();
    conversation.messages.push({
      id: randomUUID(),
      createdAt: timestamp,
      ...message,
    });
    conversation.updatedAt = timestamp;
    if (
      conversation.title === "New conversation" &&
      message.role === "user" &&
      message.content
    ) {
      conversation.title = message.content.slice(0, 48);
    }
    await this.save();
    return withTotalTokens(conversation);
  }

  async save() {}
}

export class FileConversationStore extends MemoryConversationStore {
  constructor(filePath) {
    super([]);
    this.filePath = filePath;
    this.loaded = false;
  }

  async ensureLoaded() {
    if (this.loaded) {
      return;
    }

    try {
      const raw = await readFile(this.filePath, "utf8");
      const data = JSON.parse(raw);
      this.conversations = Array.isArray(data.conversations) ? data.conversations : [];
    } catch (error) {
      if (error.code !== "ENOENT") {
        throw error;
      }
      this.conversations = [];
    }
    this.loaded = true;
  }

  async list() {
    await this.ensureLoaded();
    return super.list();
  }

  async create(title, user) {
    await this.ensureLoaded();
    return super.create(title, user);
  }

  async get(id) {
    await this.ensureLoaded();
    return super.get(id);
  }

  async delete(id) {
    await this.ensureLoaded();
    return super.delete(id);
  }

  async addMessage(id, message) {
    await this.ensureLoaded();
    return super.addMessage(id, message);
  }

  async save() {
    if (!this.loaded) {
      return;
    }

    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(
      this.filePath,
      JSON.stringify({ conversations: this.conversations }, null, 2),
      "utf8",
    );
  }
}
