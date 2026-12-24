import { getVercelOidcToken } from "@vercel/oidc";
import type { IncomingMessage, ServerResponse } from "node:http";

type ChatRole = "user" | "assistant";
type ChatMessage = { role: ChatRole; content: string };
type ChatRequest = IncomingMessage & { body?: unknown };

const MODEL = "deepseek/deepseek-v4.1-flash-1214";
const MAX_MESSAGES = 32;
const MAX_TOTAL_CHARS = 48_000;

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

async function parseBody(req: ChatRequest): Promise<unknown> {
  if (req.body && typeof req.body === "object") return req.body;

  let raw = "";
  for await (const chunk of req) {
    raw += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
    if (raw.length > 100_000) throw new Error("درخواست بیش از حد بزرگ است.");
  }

  return JSON.parse(raw || "{}");
}

function validateMessages(value: unknown): ChatMessage[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_MESSAGES) return null;

  const messages: ChatMessage[] = [];
  let total = 0;

  for (const item of value) {
    if (!item || typeof item !== "object") return null;

    const role = (item as Record<string, unknown>).role;
    const content = (item as Record<string, unknown>).content;

    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return null;

    const clean = content.trim();
    if (!clean || clean.length > 12_000) return null;

    total += clean.length;
    if (total > MAX_TOTAL_CHARS) return null;

    messages.push({ role, content: clean });
  }

  if (messages[messages.length - 1]?.role !== "user") return null;
  return messages;
}

export default async function handler(req: ChatRequest, res: ServerResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendJson(res, 405, { error: "فقط درخواست POST پذیرفته می‌شود." });
  }

  let controller: AbortController | undefined;

  try {
    const body = await parseBody(req);
    if (!body || typeof body !== "object") {
      return sendJson(res, 400, { error: "بدنه درخواست معتبر نیست." });
    }

    const input = body as Record<string, unknown>;
    const messages = validateMessages(input.messages);
    if (!messages) {
      return sendJson(res, 400, { error: "فهرست پیام‌ها معتبر نیست یا از محدودیت اندازه عبور کرده است." });
    }

    const requestedModel = input.model;
    if (requestedModel !== MODEL) {
      return sendJson(res, 400, { error: "مدل درخواستی مجاز نیست." });
    }

    const token = process.env.AI_GATEWAY_API_KEY?.trim() || await getVercelOidcToken();
    if (!token) {
      return sendJson(res, 503, { error: "اعتبار احراز هویت Vercel AI Gateway در دسترس نیست." });
    }

    controller = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) controller?.abort();
    });

    const upstream = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        stream: true,
        temperature: 0.6,
        max_tokens: 8192,
        messages: [
          {
            role: "system",
            content: "You are MR-SOUL AI, a precise and helpful assistant. Reply in the user's language. Be transparent about uncertainty. You are a separate AI service and cannot access the user's private ChatGPT session or internal ChatGPT connectors.",
          },
          ...messages,
        ],
        providerOptions: {
          gateway: {
            disallowPromptTraining: true,
          },
        },
      }),
      signal: controller.signal,
    });

    if (!upstream.ok) {
      const detail = await upstream.text();
      return sendJson(res, upstream.status, {
        error: "Vercel AI Gateway درخواست را نپذیرفت.",
        detail: detail.slice(0, 1800),
      });
    }

    if (!upstream.body) {
      return sendJson(res, 502, { error: "پاسخ جریانی از AI Gateway دریافت نشد." });
    }

    res.statusCode = 200;
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");

    const reader = upstream.body.getReader();
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        if (res.destroyed) {
          await reader.cancel();
          break;
        }
        if (part.value) res.write(Buffer.from(part.value));
      }
    } finally {
      reader.releaseLock();
      if (!res.writableEnded && !res.destroyed) res.end();
    }
  } catch (error) {
    if (res.destroyed || res.writableEnded) return;

    const message = error instanceof Error ? error.message : "خطای ناشناخته";
    console.error("MR-SOUL chat route failed:", message);
    return sendJson(res, 502, {
      error: "اتصال به مدل برقرار نشد.",
      detail: message.slice(0, 500),
    });
  }
}