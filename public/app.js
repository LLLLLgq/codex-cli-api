const state = {
  token: localStorage.getItem("codexApiToken") ?? "",
  conversations: [],
  activeId: null,
  busy: false,
  expandedUsers: new Set(),
};

const params = new URLSearchParams(window.location.search);
const tokenFromUrl = params.get("token");
const selectFromUrl = params.get("select");
const userFromUrl = params.get("user");
if (tokenFromUrl) {
  state.token = tokenFromUrl;
  localStorage.setItem("codexApiToken", tokenFromUrl);
}
if (userFromUrl) {
  state.expandedUsers.add(userFromUrl);
} else {
  state.expandedUsers.add("default");
}

const els = {
  tokenInput: document.querySelector("#tokenInput"),
  newConversation: document.querySelector("#newConversation"),
  conversationList: document.querySelector("#conversationList"),
  conversationTitle: document.querySelector("#conversationTitle"),
  deleteConversation: document.querySelector("#deleteConversation"),
  messages: document.querySelector("#messages"),
  promptForm: document.querySelector("#promptForm"),
  promptInput: document.querySelector("#promptInput"),
  sandboxInput: document.querySelector("#sandboxInput"),
  modelInput: document.querySelector("#modelInput"),
  timeoutInput: document.querySelector("#timeoutInput"),
  sendPrompt: document.querySelector("#sendPrompt"),
};

els.tokenInput.value = state.token;

function headers() {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${state.token}`,
  };
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...headers(),
      ...(options.headers ?? {}),
    },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? `HTTP ${response.status}`);
  }
  if (response.status === 204) {
    return null;
  }
  return response.json();
}

function renderList() {
  els.conversationList.innerHTML = "";
  for (const group of groupConversationsByUser(state.conversations)) {
    const userButton = document.createElement("button");
    userButton.type = "button";
    userButton.className = "user-item";
    userButton.innerHTML = `<strong></strong><span></span>`;
    userButton.querySelector("strong").textContent = group.user;
    userButton.querySelector("span").textContent =
      `${group.conversations.length} sessions · ${formatNumber(group.totalTokens)} tokens`;
    userButton.addEventListener("click", () => {
      if (state.expandedUsers.has(group.user)) {
        state.expandedUsers.delete(group.user);
      } else {
        state.expandedUsers = new Set([group.user]);
      }
      renderList();
    });
    els.conversationList.append(userButton);

    if (!state.expandedUsers.has(group.user)) {
      continue;
    }

    for (const conversation of group.conversations) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `conversation-item ${conversation.id === state.activeId ? "active" : ""}`;
    button.innerHTML = `<strong></strong><span></span>`;
    button.querySelector("strong").textContent = conversation.title;
    button.querySelector("span").textContent =
      `${conversation.messageCount} messages · ${formatNumber(conversation.totalTokens ?? 0)} tokens`;
    button.addEventListener("click", () => selectConversation(conversation.id));
    els.conversationList.append(button);
  }
  }
}

function groupConversationsByUser(conversations) {
  const groups = new Map();
  for (const conversation of conversations) {
    const user = conversation.user ?? "default";
    if (!groups.has(user)) {
      groups.set(user, []);
    }
    groups.get(user).push(conversation);
  }
  return [...groups.entries()]
    .map(([user, items]) => ({
      user,
      conversations: items,
      totalTokens: items.reduce(
        (total, conversation) => total + Number(conversation.totalTokens ?? 0),
        0,
      ),
      updatedAt: items.reduce(
        (latest, conversation) =>
          conversation.updatedAt > latest ? conversation.updatedAt : latest,
        "",
      ),
    }))
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

function renderConversation(conversation) {
  state.activeId = conversation?.id ?? null;
  els.conversationTitle.textContent = conversation?.title ?? "Select or create a conversation";
  if (conversation?.user) {
    state.expandedUsers.add(conversation.user);
  }
  els.deleteConversation.disabled = !conversation || state.busy;
  els.sendPrompt.disabled = !conversation || state.busy;

  if (!conversation) {
    els.messages.innerHTML = `
      <div class="empty-state">
        <h3>No conversation selected</h3>
        <p>Create one on the left, then send a prompt to your local Codex CLI.</p>
      </div>`;
    renderList();
    return;
  }

  els.messages.innerHTML = "";
  if (conversation.messages.length === 0) {
    els.messages.innerHTML = `
      <div class="empty-state">
        <h3>Ready</h3>
        <p>This conversation has no messages yet.</p>
      </div>`;
  }
  for (const message of conversation.messages) {
    const article = document.createElement("article");
    article.className = `message ${message.role}`;
    const label = document.createElement("div");
    label.className = "message-label";
    label.textContent = message.role;
    const pre = document.createElement("pre");
    pre.textContent = message.content;
    const time = document.createElement("div");
    time.className = "message-time";
    const tokenText = Number(message.tokenCount ?? 0) > 0
      ? ` · ${formatNumber(message.tokenCount)} tokens`
      : "";
    const modelText = message.model ? ` · model: ${message.model}` : "";
    time.textContent = `${formatTime(message.createdAt)}${tokenText}${modelText}`;
    article.append(label, pre, time);
    els.messages.append(article);
  }
  els.messages.scrollTop = els.messages.scrollHeight;
  renderList();
}

function formatNumber(value) {
  return new Intl.NumberFormat("en-US").format(Number(value ?? 0));
}

function formatTime(value) {
  if (!value) {
    return "time unavailable";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

async function loadConversations() {
  const data = await api("/api/conversations");
  state.conversations = data.conversations;
  renderList();
  if (state.activeId) {
    await selectConversation(state.activeId);
  } else if (selectFromUrl) {
    const selected =
      state.conversations.find(
        (conversation) =>
          conversation.title === selectFromUrl &&
          (!userFromUrl || conversation.user === userFromUrl),
      ) ??
      state.conversations.find((conversation) =>
        conversation.title.startsWith(selectFromUrl) &&
        (!userFromUrl || conversation.user === userFromUrl),
      );
    if (selected) {
      await selectConversation(selected.id);
    }
  }
}

async function selectConversation(id) {
  const data = await api(`/api/conversations/${id}`);
  renderConversation(data.conversation);
}

async function createConversation() {
  const data = await api("/api/conversations", {
    method: "POST",
    body: JSON.stringify({ title: "New conversation" }),
  });
  await loadConversations();
  await selectConversation(data.id);
}

async function deleteConversation() {
  if (!state.activeId) {
    return;
  }
  await api(`/api/conversations/${state.activeId}`, { method: "DELETE" });
  state.activeId = null;
  await loadConversations();
  renderConversation(null);
}

async function sendPrompt(event) {
  event.preventDefault();
  const prompt = els.promptInput.value.trim();
  if (!state.activeId || !prompt || state.busy) {
    return;
  }

  state.busy = true;
  els.sendPrompt.disabled = true;
  els.sendPrompt.textContent = "Running";
  try {
    const payload = {
      prompt,
      sandbox: els.sandboxInput.value,
      timeoutMs: Number(els.timeoutInput.value || 180000),
    };
    if (els.modelInput.value.trim()) {
      payload.model = els.modelInput.value.trim();
    }
    els.promptInput.value = "";
    const data = await api(`/api/conversations/${state.activeId}/messages`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await loadConversations();
    renderConversation(data.conversation);
  } catch (error) {
    alert(error.message);
  } finally {
    state.busy = false;
    els.sendPrompt.textContent = "Send";
    els.sendPrompt.disabled = !state.activeId;
  }
}

els.tokenInput.addEventListener("change", async () => {
  state.token = els.tokenInput.value.trim();
  localStorage.setItem("codexApiToken", state.token);
  try {
    await loadConversations();
  } catch (error) {
    alert(error.message);
  }
});

els.newConversation.addEventListener("click", () => {
  createConversation().catch((error) => alert(error.message));
});
els.deleteConversation.addEventListener("click", () => {
  deleteConversation().catch((error) => alert(error.message));
});
els.promptForm.addEventListener("submit", sendPrompt);

if (state.token) {
  loadConversations().catch(() => {});
}

setInterval(() => {
  if (!state.token || state.busy) {
    return;
  }
  loadConversations().catch(() => {});
}, 5000);
