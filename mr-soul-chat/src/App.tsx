import { useEffect, useMemo, useRef, useState } from "react";

type Role = "user" | "assistant";
type Message = { id: string; role: Role; content: string };
type Conversation = {
  id: string;
  title: string;
  updatedAt: number;
  messages: Message[];
};

const MODEL = "deepseek/deepseek-v4.1-flash-1214";
const MODEL_LABEL = "DeepSeek V4.1 Flash 1214";
const STORAGE_KEY = "mr-soul-chat:conversations:v1";

function makeId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : String(Date.now()) + "-" + Math.random().toString(36).slice(2);
}

function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is Conversation =>
      Boolean(item && typeof item.id === "string" && Array.isArray(item.messages)),
    );
  } catch {
    return [];
  }
}

function Icon({
  name,
  size = 18,
}: {
  name: "plus" | "search" | "message" | "send" | "menu" | "close" | "copy" | "sparkles" | "trash" | "arrow";
  size?: number;
}) {
  const paths: Record<string, string> = {
    plus: "M12 5v14M5 12h14",
    search: "m21 21-4.34-4.34M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
    message: "M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z",
    send: "m22 2-7 20-4-9-9-4Z M22 2 11 13",
    menu: "M4 6h16M4 12h16M4 18h16",
    close: "M18 6 6 18M6 6l12 12",
    copy: "M8 8h12v12H8z M16 8V4H4v12h4",
    sparkles: "m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z M19 14l1.1 2.9L23 18l-2.9 1.1L19 22l-1.1-2.9L15 18l2.9-1.1L19 14Z",
    trash: "M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6",
    arrow: "M7 17 17 7M7 7h10v10",
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}

function App() {
  const [conversations, setConversations] = useState<Conversation[]>(loadConversations);
  const [activeId, setActiveId] = useState<string>(() => loadConversations()[0]?.id ?? "");
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [copiedId, setCopiedId] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const active = conversations.find((conversation) => conversation.id === activeId);
  const messages = active?.messages ?? [];

  const visibleConversations = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);
    if (!needle) return sorted;
    return sorted.filter((conversation) => conversation.title.toLocaleLowerCase().includes(needle));
  }, [conversations, search]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
    } catch {
      // The chat remains usable when browser storage is unavailable or full.
    }
  }, [conversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  function createConversation() {
    const conversation: Conversation = {
      id: makeId(),
      title: "گفت‌وگوی تازه",
      updatedAt: Date.now(),
      messages: [],
    };
    setConversations((current) => [conversation, ...current]);
    setActiveId(conversation.id);
    setDraft("");
    setSidebarOpen(false);
    window.setTimeout(() => textareaRef.current?.focus(), 40);
  }

  function updateMessage(conversationId: string, messageId: string, content: string) {
    setConversations((current) =>
      current.map((conversation) =>
        conversation.id !== conversationId
          ? conversation
          : {
              ...conversation,
              updatedAt: Date.now(),
              messages: conversation.messages.map((message) =>
                message.id === messageId ? { ...message, content } : message,
              ),
            },
      ),
    );
  }

  async function sendMessage(textOverride?: string) {
    const text = (textOverride ?? draft).trim();
    if (!text || busy) return;

    let conversationId = activeId;
    let previousMessages = active?.messages ?? [];

    if (!conversationId) {
      conversationId = makeId();
      previousMessages = [];
      setActiveId(conversationId);
    }

    const userMessage: Message = { id: makeId(), role: "user", content: text };
    const assistantMessage: Message = { id: makeId(), role: "assistant", content: "" };
    const title = previousMessages.length === 0 ? text.slice(0, 42) : (active?.title ?? "گفت‌وگوی تازه");

    const conversation: Conversation = {
      id: conversationId,
      title,
      updatedAt: Date.now(),
      messages: [...previousMessages, userMessage, assistantMessage],
    };

    setConversations((current) => {
      const exists = current.some((item) => item.id === conversationId);
      return exists
        ? current.map((item) => (item.id === conversationId ? conversation : item))
        : [conversation, ...current];
    });
    setDraft("");
    setBusy(true);
    setSidebarOpen(false);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: MODEL,
          messages: [...previousMessages, userMessage].map(({ role, content }) => ({ role, content })),
        }),
      });

      if (!response.ok) {
        let detail = "پاسخ ناموفق از سرور دریافت شد.";
        try {
          const payload = (await response.json()) as { error?: string; detail?: string };
          detail = [payload.error, payload.detail].filter(Boolean).join(" ");
        } catch {
          detail = await response.text().catch(() => detail);
        }
        throw new Error(detail);
      }

      if (!response.body) throw new Error("مرورگر پاسخ جریانی را دریافت نکرد.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let answer = "";

      const processLine = (line: string) => {
        if (!line.startsWith("data:")) return;
        const data = line.slice(5).trim();
        if (!data || data === "[DONE]") return;

        try {
          const event = JSON.parse(data) as {
            choices?: Array<{ delta?: { content?: string | Array<{ text?: string }> } }>;
            error?: { message?: string };
          };
          if (event.error?.message) throw new Error(event.error.message);

          const delta = event.choices?.[0]?.delta?.content;
          const piece =
            typeof delta === "string"
              ? delta
              : Array.isArray(delta)
                ? delta.map((part) => part.text ?? "").join("")
                : "";

          if (piece) {
            answer += piece;
            updateMessage(conversationId, assistantMessage.id, answer);
          }
        } catch (error) {
          if (error instanceof Error && error.message !== "Unexpected end of JSON input") {
            throw error;
          }
        }
      };

      while (true) {
        const part = await reader.read();
        buffer += decoder.decode(part.value, { stream: !part.done });

        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) processLine(line.trimEnd());

        if (part.done) {
          if (buffer.trim()) processLine(buffer.trimEnd());
          break;
        }
      }

      if (!answer.trim()) {
        updateMessage(conversationId, assistantMessage.id, "پاسخی از مدل دریافت نشد. دوباره تلاش کن.");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "خطای نامشخص";
      updateMessage(conversationId, assistantMessage.id, "خطا: " + message);
    } finally {
      setBusy(false);
    }
  }

  async function copyMessage(message: Message) {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedId(message.id);
      window.setTimeout(() => setCopiedId(""), 1400);
    } catch {
      setCopiedId("");
    }
  }

  function deleteConversation(conversationId: string) {
    setConversations((current) => current.filter((item) => item.id !== conversationId));
    if (activeId === conversationId) {
      const next = conversations.find((item) => item.id !== conversationId);
      setActiveId(next?.id ?? "");
    }
  }

  const empty = messages.length === 0;

  return (
    <div className="app-shell">
      {sidebarOpen && <button className="mobile-backdrop" onClick={() => setSidebarOpen(false)} aria-label="بستن فهرست" />}

      <aside className={"sidebar" + (sidebarOpen ? " sidebar-open" : "")}>
        <div className="sidebar-top">
          <div className="brand">
            <div className="brand-mark"><span /><span /><span /></div>
            <div className="brand-copy">
              <strong>MR-SOUL</strong>
              <small>AI WORKSPACE</small>
            </div>
          </div>
          <button className="icon-button mobile-close" onClick={() => setSidebarOpen(false)} aria-label="بستن">
            <Icon name="close" />
          </button>
        </div>

        <button className="new-chat-button" onClick={createConversation}>
          <Icon name="plus" size={17} />
          <span>گفت‌وگوی جدید</span>
          <kbd>⌘ K</kbd>
        </button>

        <div className="sidebar-search">
          <Icon name="search" size={16} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="جست‌وجو در گفتگوها"
            aria-label="جست‌وجوی گفتگوها"
          />
        </div>

        <div className="history-heading">گفتگوهای اخیر</div>
        <div className="conversation-list">
          {visibleConversations.length === 0 ? (
            <p className="empty-history">{search ? "نتیجه‌ای پیدا نشد." : "گفتگویی ثبت نشده است."}</p>
          ) : (
            visibleConversations.map((conversation) => (
              <div
                key={conversation.id}
                className={"conversation-item" + (conversation.id === activeId ? " conversation-active" : "")}
              >
                <button
                  className="conversation-select"
                  onClick={() => {
                    setActiveId(conversation.id);
                    setSidebarOpen(false);
                  }}
                >
                  <Icon name="message" size={15} />
                  <span>{conversation.title}</span>
                </button>
                <button
                  className="conversation-delete"
                  onClick={() => deleteConversation(conversation.id)}
                  aria-label="حذف گفتگو"
                  title="حذف گفتگو"
                >
                  <Icon name="trash" size={14} />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="sidebar-bottom">
          <div className="gateway-card">
            <div className="gateway-card-icon"><Icon name="sparkles" size={17} /></div>
            <div>
              <strong>Vercel AI Gateway</strong>
              <small>اتصال امن سمت سرور</small>
            </div>
            <span className="status-dot" />
          </div>
          <div className="profile-row">
            <div className="profile-avatar">S</div>
            <div className="profile-copy">
              <strong>MR-SOUL</strong>
              <small>فضای کاری شخصی</small>
            </div>
            <span className="profile-more">•••</span>
          </div>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="topbar-start">
            <button className="icon-button mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="باز کردن فهرست">
              <Icon name="menu" />
            </button>
            <div className="mobile-brand">MR-SOUL</div>
            <div className="model-picker">
              <span className="model-status" />
              <span>{MODEL_LABEL}</span>
              <span className="model-chevron">⌄</span>
              <div className="model-hint">مدل فعال</div>
            </div>
          </div>
          <div className="topbar-end">
            <span className="topbar-label">محیط آزمایشی</span>
            <div className="topbar-avatar">S</div>
          </div>
        </header>

        <section className="chat-viewport">
          {empty ? (
            <div className="welcome-panel">
              <div className="welcome-symbol"><Icon name="sparkles" size={28} /></div>
              <div className="eyebrow">یک فضای واحد برای فکر کردن و ساختن</div>
              <h1>امروز روی چه چیزی کار می‌کنیم؟</h1>
              <p>با MR-SOUL گفتگو کن؛ رابط React مستقل با مدل DeepSeek از طریق Vercel AI Gateway.</p>
              <div className="suggestion-grid">
                <button onClick={() => sendMessage("معماری یک اپلیکیشن React حرفه‌ای را برایم طراحی کن.")}>
                  <span className="suggestion-icon violet">⌘</span>
                  <span><strong>طراحی معماری</strong><small>ساختار پروژه و تصمیم‌های فنی</small></span>
                  <Icon name="arrow" size={15} />
                </button>
                <button onClick={() => sendMessage("این ایده را به یک برنامه اجرایی مرحله‌ای تبدیل کن.")}>
                  <span className="suggestion-icon blue">↗</span>
                  <span><strong>برنامه‌ریزی پروژه</strong><small>از ایده تا انتشار</small></span>
                  <Icon name="arrow" size={15} />
                </button>
                <button onClick={() => sendMessage("برای اتصال امن یک سرویس هوش مصنوعی به Vercel چه نکاتی را باید رعایت کنم؟")}>
                  <span className="suggestion-icon mint">◈</span>
                  <span><strong>تحلیل فنی</strong><small>بررسی کد و زیرساخت</small></span>
                  <Icon name="arrow" size={15} />
                </button>
              </div>
            </div>
          ) : (
            <div className="message-list">
              {messages.map((message) => (
                <article key={message.id} className={"message-row " + message.role}>
                  {message.role === "assistant" ? (
                    <div className="message-avatar assistant-avatar"><span className="mini-mark">✦</span></div>
                  ) : (
                    <div className="message-avatar user-avatar">S</div>
                  )}
                  <div className="message-body">
                    <div className="message-author">{message.role === "assistant" ? "MR-SOUL" : "شما"}</div>
                    <div className="message-text">
                      {message.content || (busy ? <span className="typing-indicator"><i /><i /><i /></span> : "")}
                    </div>
                    {message.role === "assistant" && message.content && (
                      <div className="message-actions">
                        <button onClick={() => copyMessage(message)} aria-label="کپی پاسخ">
                          <Icon name="copy" size={14} />
                          {copiedId === message.id ? "کپی شد" : "کپی"}
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ))}
              <div ref={bottomRef} />
            </div>
          )}
        </section>

        <footer className="composer-area">
          <div className="composer-wrap">
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder="پیامت را بنویس..."
              rows={1}
              aria-label="متن پیام"
            />
            <div className="composer-toolbar">
              <div className="composer-meta">
                <span className="composer-model-dot" />
                <span>{MODEL_LABEL}</span>
                <span className="meta-divider">·</span>
                <span>پاسخ جریانی</span>
              </div>
              <button
                className="send-button"
                onClick={() => void sendMessage()}
                disabled={!draft.trim() || busy}
                aria-label="ارسال پیام"
              >
                <Icon name="send" size={17} />
              </button>
            </div>
          </div>
          <p className="disclaimer">
            پاسخ‌های هوش مصنوعی ممکن است خطا داشته باشند. این برنامه مستقل است و به نشست خصوصی ChatGPT دسترسی ندارد.
          </p>
        </footer>
      </main>
    </div>
  );
}

export default App;