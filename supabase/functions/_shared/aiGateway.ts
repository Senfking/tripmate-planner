// AI provider router with an Anthropic-compatible surface.
//
// Every AI feature in this project was written against Anthropic's
// /v1/messages API. `anthropicCompatFetch(url, init)` is a drop-in
// replacement for `fetch("https://api.anthropic.com/v1/messages", ...)`:
//
//   1. If ANTHROPIC_API_KEY is set, the request goes to Claude via the
//      official SDK. Legacy model IDs in call sites are mapped to current
//      models (haiku -> Claude Haiku 5.5, sonnet/opus -> Claude Sonnet 5.5).
//   2. If Claude fails (no key, network, 429/5xx, refusal, or a forced tool
//      call that never came back) the same request is replayed through the
//      Lovable AI Gateway (Gemini, billed to Lovable credits), translated to
//      OpenAI chat-completions and back.
//
// Call sites keep working unchanged: `res.ok`, `res.status`, `res.text()`,
// `res.json()` and `data.content[]` all behave as before.
//
// `chatCompletionsFetch(init)` is the mirror image for the few call sites
// written against the OpenAI chat-completions shape of the Lovable gateway.

import Anthropic from "npm:@anthropic-ai/sdk@1.10.0";

const GATEWAY_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";

const CLAUDE_HAIKU = "claude-haiku-5-5";
const CLAUDE_SONNET = "claude-sonnet-5-5";

// Legacy Claude model ID in a call site -> current Claude model.
export function mapClaudeModel(model: string): string {
  const m = (model || "").toLowerCase();
  if (m.includes("sonnet") || m.includes("opus")) return CLAUDE_SONNET;
  return CLAUDE_HAIKU;
}

// Claude model -> closest Lovable AI equivalent (fallback path only).
//  haiku  = fast/cheap workhorse (intent parsing, ranking, short copy)
//  sonnet = stronger multimodal reasoning (receipts, bookings, PDF/HTML parsing)
export function mapModel(claudeModel: string): string {
  const m = (claudeModel || "").toLowerCase();
  if (m.includes("opus")) return "google/gemini-3.1-pro-preview";
  if (m.includes("sonnet")) return "google/gemini-2.5-pro";
  return "google/gemini-3.6-flash";
}

let cachedClient: Anthropic | null = null;
function claudeClient(): Anthropic | null {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return null;
  if (!cachedClient) {
    // Callers run their own timeouts/retries inside an edge-function wall
    // clock, so keep SDK retries short.
    cachedClient = new Anthropic({ apiKey: key, maxRetries: 1 });
  }
  return cachedClient;
}

function isAbort(e: unknown): boolean {
  return e instanceof Anthropic.APIUserAbortError ||
    (e instanceof Error && e.name === "AbortError");
}

type ClaudeResult =
  | { ok: true; message: Record<string, any> }
  | { ok: false; status: number; message: string };

/**
 * Send an Anthropic-shaped request body to Claude. Never throws except on
 * caller abort; every other failure comes back as { ok: false } so the
 * caller can fall back to the Lovable gateway.
 */
async function callClaude(
  client: Anthropic,
  body: Record<string, any>,
  signal: AbortSignal | null | undefined,
): Promise<ClaudeResult> {
  const model = mapClaudeModel(body.model);
  const tc = body.tool_choice;
  const forcedTool = tc?.type === "tool" || tc?.type === "any";

  const params: Record<string, any> = {
    model,
    max_tokens: typeof body.max_tokens === "number" ? body.max_tokens : 4096,
    messages: body.messages,
  };
  if (body.system) params.system = body.system;
  if (Array.isArray(body.tools) && body.tools.length > 0) params.tools = body.tools;
  // temperature / top_p / top_k are intentionally dropped: current Claude
  // models reject non-default sampling parameters with a 400.

  if (model === CLAUDE_HAIKU) {
    // Short structured calls: keep the old no-thinking latency profile.
    // Haiku 5.5 accepts forced tool_choice when thinking is disabled.
    params.thinking = { type: "disabled" };
    if (tc) params.tool_choice = tc;
  } else {
    // Sonnet 5.5 cannot disable thinking; between_tools is its
    // thinking-off mode. It also rejects forced tool_choice, so steer
    // with auto + instruction and verify the tool call below.
    params.thinking = { type: "between_tools" };
    params.output_config = { effort: "medium" };
    if (forcedTool) {
      params.tool_choice = { type: "auto" };
      const name = tc?.name ? `the ${tc.name} tool` : "one of the provided tools";
      const nudge = `Respond only by calling ${name}.`;
      params.system = Array.isArray(params.system)
        ? [...params.system, { type: "text", text: nudge }]
        : [params.system, nudge].filter(Boolean).join("\n\n");
    } else if (tc) {
      params.tool_choice = tc;
    }
    // Server-side refusal fallback (routes a declined request to a model
    // chosen by refusal category, inside the same API call).
    params.betas = ["server-side-fallback-2026-07-01"];
    params.fallbacks = "default";
  }

  try {
    const msg = await client.beta.messages.create(params as any, { signal: signal ?? undefined });
    if (msg.stop_reason === "refusal") {
      return { ok: false, status: 502, message: `Claude refused (${msg.stop_details?.category ?? "unknown"})` };
    }
    // Callers only understand text / tool_use blocks.
    const content = (msg.content as Record<string, any>[]).filter(
      (b) => b.type === "text" || b.type === "tool_use",
    );
    if (forcedTool && !content.some((b) => b.type === "tool_use")) {
      return { ok: false, status: 502, message: "Claude did not return the required tool call" };
    }
    return {
      ok: true,
      message: {
        id: msg.id,
        type: "message",
        role: "assistant",
        model: msg.model,
        content,
        stop_reason: msg.stop_reason,
        usage: msg.usage,
      },
    };
  } catch (e) {
    if (isAbort(e)) throw e;
    if (e instanceof Anthropic.APIError) {
      return { ok: false, status: e.status ?? 502, message: `Claude API ${e.status}: ${e.message}` };
    }
    return { ok: false, status: 502, message: `Claude call failed: ${(e as Error)?.message ?? e}` };
  }
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type AnthropicBlock = Record<string, any>;

function systemToText(system: unknown): string {
  if (!system) return "";
  if (typeof system === "string") return system;
  if (Array.isArray(system)) {
    return system
      .map((b: AnthropicBlock) => (typeof b === "string" ? b : b?.text || ""))
      .filter(Boolean)
      .join("\n\n");
  }
  return "";
}

function contentToOpenAI(content: unknown): unknown {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";

  const parts: Record<string, unknown>[] = [];
  for (const block of content as AnthropicBlock[]) {
    if (!block || typeof block !== "object") continue;
    if (block.type === "text") {
      parts.push({ type: "text", text: block.text ?? "" });
    } else if (block.type === "image") {
      const src = block.source || {};
      const url =
        src.type === "url"
          ? src.url
          : `data:${src.media_type || "image/jpeg"};base64,${src.data}`;
      parts.push({ type: "image_url", image_url: { url } });
    } else if (block.type === "document") {
      // Anthropic PDF blocks — pass the text if present, otherwise skip.
      if (block.source?.type === "text" && block.source?.data) {
        parts.push({ type: "text", text: String(block.source.data) });
      }
    }
  }

  // Plain single text part -> plain string (widest provider support).
  if (parts.length === 1 && parts[0].type === "text") return parts[0].text;
  return parts;
}

function anthropicError(status: number, message: string): Response {
  return new Response(
    JSON.stringify({ type: "error", error: { type: "api_error", message } }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

/**
 * Drop-in replacement for `fetch("https://api.anthropic.com/v1/messages", init)`.
 * The URL argument is ignored; only `init.body` and `init.signal` are used.
 */
export async function anthropicCompatFetch(
  _url: string,
  init: RequestInit = {},
): Promise<Response> {
  let body: Record<string, any>;
  try {
    body = JSON.parse(typeof init.body === "string" ? init.body : "{}");
  } catch {
    return anthropicError(400, "Invalid JSON request body");
  }

  const client = claudeClient();
  if (client) {
    const result = await callClaude(client, body, init.signal);
    if (result.ok) return jsonResponse(result.message);
    console.error(`[aiGateway] ${result.message} — falling back to Lovable AI Gateway`);
    if (!Deno.env.get("LOVABLE_API_KEY")) {
      return anthropicError(result.status, result.message);
    }
  }
  return lovableAnthropicCompat(body, init.signal);
}

/** Anthropic-shaped body -> Lovable AI Gateway -> Anthropic-shaped response. */
async function lovableAnthropicCompat(
  body: Record<string, any>,
  signal: AbortSignal | null | undefined,
): Promise<Response> {
  const lovableKey = Deno.env.get("LOVABLE_API_KEY");
  if (!lovableKey) {
    return anthropicError(500, "Neither ANTHROPIC_API_KEY nor LOVABLE_API_KEY is configured");
  }

  const messages: Record<string, unknown>[] = [];
  const systemText = systemToText(body.system);
  if (systemText) messages.push({ role: "system", content: systemText });

  for (const m of (body.messages || []) as AnthropicBlock[]) {
    messages.push({ role: m.role, content: contentToOpenAI(m.content) });
  }

  const payload: Record<string, unknown> = {
    model: mapModel(body.model),
    messages,
  };
  // Gemini spends part of the output budget on internal reasoning tokens, so
  // give the same headroom Claude had for visible text.
  if (typeof body.max_tokens === "number") {
    payload.max_tokens = body.max_tokens + 2048;
  }
  payload.reasoning = { effort: "low" };

  if (typeof body.temperature === "number") payload.temperature = body.temperature;

  // Anthropic tool-use -> OpenAI function calling
  if (Array.isArray(body.tools) && body.tools.length > 0) {
    payload.tools = body.tools.map((t: AnthropicBlock) => ({
      type: "function",
      function: {
        name: t.name,
        description: t.description || "",
        parameters: t.input_schema || { type: "object", properties: {} },
      },
    }));
    const tc = body.tool_choice;
    if (tc?.type === "tool" && tc.name) {
      payload.tool_choice = { type: "function", function: { name: tc.name } };
    } else if (tc?.type === "any") {
      payload.tool_choice = "required";
    }
  }

  let res: Response;
  try {
    res = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${lovableKey}`,
        "X-Lovable-AIG-SDK": "fetch",
      },
      body: JSON.stringify(payload),
      signal: signal ?? null,
    });
  } catch (e) {
    // Preserve AbortError semantics for callers that use timeouts.
    throw e;
  }

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    return new Response(
      JSON.stringify({
        type: "error",
        error: { type: "api_error", message: `Lovable AI Gateway ${res.status}: ${text.slice(0, 800)}` },
      }),
      { status: res.status, headers: { "Content-Type": "application/json" } },
    );
  }

  const data = await res.json().catch(() => null);
  const choice = data?.choices?.[0];
  if (!choice) {
    return anthropicError(502, "Lovable AI Gateway returned no completion");
  }

  const content: AnthropicBlock[] = [];
  const msg = choice.message || {};

  if (Array.isArray(msg.tool_calls)) {
    for (const call of msg.tool_calls) {
      let input: unknown = {};
      try {
        input = JSON.parse(call?.function?.arguments || "{}");
      } catch {
        input = {};
      }
      content.push({
        type: "tool_use",
        id: call?.id || `toolu_${crypto.randomUUID()}`,
        name: call?.function?.name,
        input,
      });
    }
  }

  if (typeof msg.content === "string" && msg.content.length > 0) {
    content.push({ type: "text", text: msg.content });
  } else if (Array.isArray(msg.content)) {
    for (const part of msg.content) {
      if (part?.type === "text" && part.text) content.push({ type: "text", text: part.text });
    }
  }

  const anthropicShaped = {
    id: data?.id || `msg_${crypto.randomUUID()}`,
    type: "message",
    role: "assistant",
    model: body.model,
    content,
    stop_reason: content.some((c) => c.type === "tool_use") ? "tool_use" : "end_turn",
    usage: {
      input_tokens: data?.usage?.prompt_tokens ?? 0,
      output_tokens: data?.usage?.completion_tokens ?? 0,
    },
  };

  return new Response(JSON.stringify(anthropicShaped), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

// ---------------------------------------------------------------------------
// OpenAI chat-completions surface (call sites written for the Lovable gateway)
// ---------------------------------------------------------------------------

function openAIToAnthropic(body: Record<string, any>): Record<string, any> {
  const system: string[] = [];
  const messages: Record<string, unknown>[] = [];
  for (const m of (body.messages || []) as Record<string, any>[]) {
    const text = typeof m.content === "string"
      ? m.content
      : Array.isArray(m.content)
      ? m.content.map((p: any) => p?.text ?? "").join("")
      : "";
    if (m.role === "system") system.push(text);
    else messages.push({ role: m.role === "assistant" ? "assistant" : "user", content: text });
  }
  const out: Record<string, any> = {
    // These call sites used Gemini Flash-class models: map to the Haiku tier.
    model: CLAUDE_HAIKU,
    max_tokens: typeof body.max_tokens === "number" ? body.max_tokens : 4096,
    messages,
  };
  if (system.length) out.system = system.join("\n\n");
  if (Array.isArray(body.tools) && body.tools.length > 0) {
    out.tools = body.tools.map((t: any) => ({
      name: t.function?.name,
      description: t.function?.description || "",
      input_schema: t.function?.parameters || { type: "object", properties: {} },
    }));
    const tc = body.tool_choice;
    if (tc?.type === "function" && tc.function?.name) {
      out.tool_choice = { type: "tool", name: tc.function.name };
    } else if (tc === "required") {
      out.tool_choice = { type: "any" };
    }
  }
  return out;
}

function anthropicToOpenAI(msg: Record<string, any>): Record<string, unknown> {
  const blocks = (msg.content || []) as Record<string, any>[];
  const text = blocks.filter((b) => b.type === "text").map((b) => b.text).join("");
  const toolCalls = blocks.filter((b) => b.type === "tool_use").map((b) => ({
    id: b.id,
    type: "function",
    function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
  }));
  return {
    id: msg.id,
    object: "chat.completion",
    model: msg.model,
    choices: [{
      index: 0,
      message: {
        role: "assistant",
        content: text || null,
        ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      },
      finish_reason: toolCalls.length ? "tool_calls" : "stop",
    }],
    usage: {
      prompt_tokens: msg.usage?.input_tokens ?? 0,
      completion_tokens: msg.usage?.output_tokens ?? 0,
    },
  };
}

/**
 * Drop-in replacement for `fetch(LOVABLE_GATEWAY_URL, init)` with an
 * OpenAI chat-completions body. Routes to Claude when ANTHROPIC_API_KEY is
 * set and falls back to the Lovable gateway (with the original body and
 * headers) on any Claude failure.
 */
export async function chatCompletionsFetch(init: RequestInit = {}): Promise<Response> {
  const client = claudeClient();
  if (client && typeof init.body === "string") {
    let body: Record<string, any> | null = null;
    try {
      body = JSON.parse(init.body);
    } catch {
      body = null;
    }
    if (body) {
      const result = await callClaude(client, openAIToAnthropic(body), init.signal);
      if (result.ok) return jsonResponse(anthropicToOpenAI(result.message));
      console.error(`[aiGateway] ${result.message} — falling back to Lovable AI Gateway`);
    }
  }
  return fetch(GATEWAY_URL, init);
}
