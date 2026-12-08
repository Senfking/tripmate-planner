import { anthropicCompatFetch } from "../_shared/aiGateway.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkAndIncrement, rateLimitResponse } from "../_shared/rateLimit.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SHARED_PATTERN = /(?:^|\b)(tax|vat|service(?:\s*charge)?|tip|gratuity|surcharge)(?:\b|$)/i;

const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

function parseMoney(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;

  const raw = value.trim().replace(/[^\d.,-]/g, "");
  if (!raw) return null;

  if (raw.includes(".") && raw.includes(",")) {
    const lastDot = raw.lastIndexOf(".");
    const lastComma = raw.lastIndexOf(",");
    const decimalSeparator = lastDot > lastComma ? "." : ",";
    const thousandSeparator = decimalSeparator === "." ? "," : ".";
    const normalized = raw.split(thousandSeparator).join("").replace(decimalSeparator, ".");
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
  }

  if (/[.,]\d{3}(?:[.,]\d{3})*$/.test(raw)) {
    const parsed = Number(raw.replace(/[.,]/g, ""));
    return Number.isFinite(parsed) ? parsed : null;
  }

  const parsed = Number(raw.replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

const normalizeItemKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function buildSharedLabel(names: string[], total: number) {
  if (total < -0.005) return "Receipt adjustment";
  const hasTax = names.some((name) => /tax|vat/i.test(name));
  const hasService = names.some((name) => /service|tip|gratuity|surcharge/i.test(name));
  if (hasTax && hasService) return "Tax & service";
  if (hasTax) return "Tax";
  if (hasService) return "Service & tips";
  return "Shared receipt costs";
}

function normalizeReceiptPayload(payload: any) {
  const amount = parseMoney(payload?.amount);
  const rawItems = Array.isArray(payload?.line_items) ? payload.line_items : [];

  const cleanedItems = rawItems
    .map((item: any) => {
      const name = String(item?.name ?? "").trim();
      const quantity = Math.max(1, Math.round(parseMoney(item?.quantity) ?? Number(item?.quantity) ?? 1));
      let totalPrice = parseMoney(item?.total_price) ?? 0;
      let unitPrice = parseMoney(item?.unit_price);

      if (totalPrice <= 0 && unitPrice && quantity > 0) {
        totalPrice = unitPrice * quantity;
      }

      if ((!unitPrice || unitPrice <= 0) && totalPrice > 0 && quantity > 0) {
        unitPrice = totalPrice / quantity;
      }

      return {
        name,
        quantity,
        unit_price: unitPrice ? roundMoney(unitPrice) : null,
        total_price: roundMoney(totalPrice),
        is_shared: Boolean(item?.is_shared) || SHARED_PATTERN.test(name),
      };
    })
    .filter((item: any) => item.name && item.total_price > 0);

  const groups = new Map<string, any[]>();
  for (const item of cleanedItems) {
    if (item.is_shared) continue;
    const key = normalizeItemKey(item.name);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }

  const canonicalUnitPrices = new Map<string, number>();
  for (const [key, items] of groups.entries()) {
    const qtyOneUnits = items
      .filter((item) => item.quantity === 1)
      .map((item) => item.total_price)
      .filter((value) => value > 0);

    const candidateUnits = qtyOneUnits.length > 0
      ? qtyOneUnits
      : items
          .map((item) => Math.max(item.unit_price ?? 0, item.total_price / Math.max(item.quantity, 1)))
          .filter((value) => value > 0);

    if (candidateUnits.length > 0) {
      canonicalUnitPrices.set(key, Math.max(...candidateUnits));
    }
  }

  const normalizedItems = cleanedItems.map((item: any) => {
    if (item.is_shared) return item;

    const canonicalUnit = canonicalUnitPrices.get(normalizeItemKey(item.name));
    if (!canonicalUnit) return item;

    let unitPrice = item.unit_price ?? item.total_price / Math.max(item.quantity, 1);
    let totalPrice = item.total_price;
    const impliedUnit = totalPrice / Math.max(item.quantity, 1);

    if (item.quantity > 1 && impliedUnit > 0 && impliedUnit < canonicalUnit * 0.75) {
      unitPrice = canonicalUnit;
      totalPrice = canonicalUnit * item.quantity;
    } else if (!item.unit_price || Math.abs(item.unit_price - canonicalUnit) / canonicalUnit > 0.25) {
      unitPrice = canonicalUnit;
    }

    return {
      ...item,
      unit_price: roundMoney(unitPrice),
      total_price: roundMoney(totalPrice),
    };
  });

  const claimableItems = normalizedItems.filter((item: any) => !item.is_shared);
  const explicitSharedItems = normalizedItems.filter((item: any) => item.is_shared);
  const claimableTotal = roundMoney(claimableItems.reduce((sum: number, item: any) => sum + item.total_price, 0));
  const explicitSharedTotal = roundMoney(explicitSharedItems.reduce((sum: number, item: any) => sum + item.total_price, 0));
  const normalizedAmount = amount ?? roundMoney(claimableTotal + explicitSharedTotal);
  const sharedTotal = roundMoney(normalizedAmount - claimableTotal);

  const line_items = Math.abs(sharedTotal) >= 0.01
    ? [
        ...claimableItems,
        {
          name: buildSharedLabel(explicitSharedItems.map((item: any) => item.name), sharedTotal),
          quantity: 1,
          unit_price: sharedTotal,
          total_price: sharedTotal,
          is_shared: true,
        },
      ]
    : claimableItems;

  return {
    ...payload,
    amount: normalizedAmount,
    currency: typeof payload?.currency === "string" ? payload.currency.toUpperCase() : payload?.currency,
    line_items,
  };
}

const SUPPORTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

const RECEIPT_CATEGORIES = ["food", "transport", "accommodation", "activities", "shopping", "other"] as const;
const TRAVEL_KINDS = ["flight", "transport", "hotel", "activity"] as const;

const SYSTEM_PROMPT = `You are a precise receipt and invoice reader for a group travel expense app.
Rules:
- Read every character carefully. Never confuse table numbers, order numbers or reference codes with the merchant name.
- The merchant name is the business name printed most prominently, or derivable from a website/email on the receipt.
- Outside the US, numeric dates are almost always DD/MM/YYYY (e.g. "06/04/2026" in Indonesia is 6 April 2026).
- Thousand separators vary by locale: "317,625" and "317.625" on an Indonesian receipt both mean 317625.
- The total is the final amount the customer pays, after tax, service and discounts.
- Extract every printed line as its own line item. Never merge lines, even if two lines show the same product.
- Include tax, service charge and fee lines as separate line items.
- Booking confirmations, invoices and digital receipts (PDF or screenshot) count as receipts.
- If the file is clearly not a receipt, invoice or booking confirmation, set is_receipt to false.
- "date" is when the money was paid. A ticket or booking also has travel dates: put those in "travel", never in "date".
- Fill "travel" only for tickets and bookings: flights, trains, buses, ferries, hotel or rental stays, event or tour tickets. One entry per flight leg (a return trip is two legs), per stay, per event. Use exactly the dates, times, places and codes printed; leave a field null rather than guess.
- Leave "travel" empty for ordinary purchases: meals, shopping, a taxi or ride paid on the spot.`;

const RECEIPT_TOOL = {
  name: "record_receipt",
  description: "Record the structured contents of the receipt.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["is_receipt", "title", "amount", "currency", "date", "category", "notes", "line_items", "travel"],
    properties: {
      is_receipt: { type: "boolean", description: "False only if the file is clearly not a receipt, invoice or booking confirmation." },
      title: { type: ["string", "null"], description: "Merchant or business name only. No table/order numbers or codes." },
      amount: { type: ["number", "null"], description: "Final total paid, as a plain number in the receipt currency." },
      currency: { type: ["string", "null"], description: "3-letter ISO 4217 code inferred from symbols, language and location (IDR, THB, EUR...)." },
      date: { type: ["string", "null"], description: "Purchase date as YYYY-MM-DD." },
      category: { type: "string", enum: [...RECEIPT_CATEGORIES] },
      notes: { type: ["string", "null"], description: "2-5 key purchased items as bullets, one per line, each starting with '• ' (e.g. '• 2x Pad Thai'). Null if nothing noteworthy." },
      line_items: {
        type: "array",
        description: "Every printed line item, including tax/service/fee lines. Empty if none are visible.",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "quantity", "unit_price", "total_price"],
          properties: {
            name: { type: "string", description: "Item description, abbreviations expanded when obvious." },
            quantity: { type: "number", description: "Units on this printed line (default 1)." },
            unit_price: { type: ["number", "null"], description: "Price per unit, or null if not shown." },
            total_price: { type: "number", description: "Full printed line total, never the per-unit price. '2 NASI GORENG 100,000' => quantity 2, unit_price 50000, total_price 100000." },
          },
        },
      },
      travel: {
        type: "array",
        description: "Tickets and bookings only: one entry per flight leg, train/bus/ferry ride, hotel stay or event. Empty for ordinary purchases.",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["kind", "title", "provider", "reference", "number", "from", "to", "date", "end_date", "depart_time", "arrive_time", "arrives_next_day"],
          properties: {
            kind: { type: "string", enum: [...TRAVEL_KINDS] },
            title: { type: ["string", "null"], description: "Hotel, event or tour name; for flights the airline and flight number (e.g. 'Bangkok Airways PG123')." },
            provider: { type: ["string", "null"], description: "Airline, operator, hotel chain or ticket seller." },
            reference: { type: ["string", "null"], description: "Booking reference / PNR / confirmation code." },
            number: { type: ["string", "null"], description: "Flight, train or bus number (e.g. 'PG123')." },
            from: { type: ["string", "null"], description: "Departure city with airport code when printed, e.g. 'Bangkok (BKK)'." },
            to: { type: ["string", "null"], description: "Arrival city with airport code when printed, e.g. 'Koh Samui (USM)'. For a stay or event: its city or address." },
            date: { type: ["string", "null"], description: "Travel date as YYYY-MM-DD: departure date, check-in date or event date. Never the purchase date." },
            end_date: { type: ["string", "null"], description: "Check-out date or last event day as YYYY-MM-DD. Null for a single flight leg." },
            depart_time: { type: ["string", "null"], description: "Local departure or start time as HH:MM (24h)." },
            arrive_time: { type: ["string", "null"], description: "Local arrival time as HH:MM (24h)." },
            arrives_next_day: { type: ["boolean", "null"], description: "True when the leg lands on a later day than it departs (e.g. '+1')." },
          },
        },
      },
    },
  },
};

function jsonError(status: number, code: string, message: string) {
  return new Response(JSON.stringify({ error: true, code, message }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** Fallback for the Lovable gateway path, which may answer with JSON text. */
function extractJsonFromText(content: unknown): Record<string, unknown> | null {
  if (!Array.isArray(content)) return null;
  const text = content.filter((b: any) => b?.type === "text").map((b: any) => b.text).join("");
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

/** Coerce the model output to the documented shape; drop anything malformed. */
function validateReceipt(raw: Record<string, any>) {
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const date = str(raw.date);
  const currency = str(raw.currency);
  return {
    title: str(raw.title),
    amount: raw.amount,
    currency: currency && /^[A-Za-z]{3}$/.test(currency) ? currency.toUpperCase() : null,
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
    category: RECEIPT_CATEGORIES.includes(raw.category) ? raw.category : "other",
    notes: str(raw.notes),
    line_items: Array.isArray(raw.line_items) ? raw.line_items.filter((i: any) => i && typeof i === "object") : [],
    travel: validateTravel(raw.travel),
  };
}

/** Travel segments from a ticket: keep only well-formed entries with a date. */
function validateTravel(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const day = (v: unknown) => {
    const s = text(v, 10);
    return s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
  };
  const time = (v: unknown) => {
    const s = text(v, 5);
    return s && /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : null;
  };
  return raw
    .filter((t: any) => t && typeof t === "object" && (TRAVEL_KINDS as readonly string[]).includes(t.kind))
    .map((t: any) => ({
      kind: t.kind as typeof TRAVEL_KINDS[number],
      title: text(t.title, 200),
      provider: text(t.provider, 200),
      reference: text(t.reference, 120),
      number: text(t.number, 20),
      from: text(t.from, 200),
      to: text(t.to, 200),
      date: day(t.date),
      end_date: day(t.end_date),
      depart_time: time(t.depart_time),
      arrive_time: time(t.arrive_time),
      arrives_next_day: t.arrives_next_day === true,
    }))
    .filter((t) => t.date || t.end_date)
    .slice(0, 8);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    // Auth check
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return jsonError(401, "unauthorized", "Unauthorized");
    }
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error: authErr } = await supabase.auth.getUser();
    if (authErr || !user) {
      return jsonError(401, "unauthorized", "Unauthorized");
    }

    // Rate limit: 20 receipt scans / hour / user.
    const _rlClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const rl = await checkAndIncrement(_rlClient, user.id, "scan-receipt", 20);
    if (!rl.allowed) {
      return rateLimitResponse(corsHeaders, rl);
    }

    const body = await req.json().catch(() => null);
    const image = body?.image;
    if (!image || typeof image !== "string") {
      return jsonError(400, "missing_image", "Missing image");
    }
    // Cap base64 payload at ~14 MB (~10 MB raw file) to prevent abuse / oversized AI calls.
    // The client downscales photos to ~1-2 MB JPEGs before upload.
    if (image.length > 14_000_000) {
      return jsonError(413, "too_large", "File too large (max ~10 MB)");
    }

    const dataUrl = image.match(/^data:([\w/+.-]+);base64,(.+)$/s);
    const mediaType = (dataUrl?.[1] ?? "image/jpeg").toLowerCase();
    const base64Data = dataUrl?.[2] ?? image;

    let fileBlock: Record<string, unknown>;
    if (mediaType === "application/pdf") {
      fileBlock = { type: "document", source: { type: "base64", media_type: "application/pdf", data: base64Data } };
    } else if (SUPPORTED_IMAGE_TYPES.has(mediaType)) {
      fileBlock = { type: "image", source: { type: "base64", media_type: mediaType, data: base64Data } };
    } else {
      return jsonError(415, "unsupported_type", "Unsupported file type. Use a photo (JPG, PNG, WebP) or a PDF.");
    }

    // Optional context from the client: helps resolve year-less dates and
    // ambiguous currency symbols ("$", "kr") on receipts.
    const ctx = {
      today: new Date().toISOString().slice(0, 10),
      tripStart: typeof body?.trip_start === "string" ? body.trip_start : null,
      tripEnd: typeof body?.trip_end === "string" ? body.trip_end : null,
      defaultCurrency: typeof body?.default_currency === "string" ? body.default_currency.toUpperCase() : null,
    };
    const contextLines = [
      `Today is ${ctx.today}.`,
      ctx.tripStart ? `The trip runs ${ctx.tripStart}${ctx.tripEnd ? ` to ${ctx.tripEnd}` : ""}; receipts are almost always dated inside that range.` : null,
      ctx.defaultCurrency ? `The group's settlement currency is ${ctx.defaultCurrency}. Only use it if the receipt itself does not indicate a currency.` : null,
    ].filter(Boolean).join("\n");

    const response = await anthropicCompatFetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 4096,
        system: SYSTEM_PROMPT,
        tools: [RECEIPT_TOOL],
        tool_choice: { type: "tool", name: RECEIPT_TOOL.name },
        messages: [
          {
            role: "user",
            content: [
              fileBlock,
              { type: "text", text: `${contextLines}\n\nExtract this receipt by calling ${RECEIPT_TOOL.name}.` },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error("scan-receipt AI error:", response.status, errText.slice(0, 800));
      return jsonError(502, "ai_failed", "AI extraction failed");
    }

    const result = await response.json();
    const toolUse = (result.content ?? []).find((b: any) => b?.type === "tool_use" && b?.name === RECEIPT_TOOL.name);
    const raw = toolUse?.input ?? extractJsonFromText(result.content);
    if (!raw || typeof raw !== "object") {
      return jsonError(502, "parse_failed", "Could not parse AI response");
    }
    if (raw.is_receipt === false) {
      return jsonError(422, "not_a_receipt", "This doesn't look like a receipt or invoice.");
    }

    const parsed = normalizeReceiptPayload(validateReceipt(raw));

    // Track AI usage server-side
    const svcClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    await svcClient.from("analytics_events").insert({
      event_name: "ai_receipt_scan",
      user_id: user.id,
      properties: { source: "edge_function" },
    });

    return new Response(JSON.stringify(parsed), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("scan-receipt error:", err);
    return jsonError(500, "internal", "Internal error");
  }
});
