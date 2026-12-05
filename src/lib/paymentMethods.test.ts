import { describe, it, expect } from "vitest";
import { cleanHandle, isValidIban, paymentOptions, formatIban } from "@/lib/paymentMethods";
describe("paymentMethods", () => {
  it("cleans handles", () => {
    expect(cleanHandle("@olivern")).toBe("olivern");
    expect(cleanHandle("https://paypal.me/olivern/10EUR")).toBe("olivern");
    expect(cleanHandle("revolut.me/oli.n")).toBe("oli.n");
    expect(cleanHandle(" https://wise.com/pay/me/olivern ")).toBe("olivern");
  });
  it("validates IBAN checksum", () => {
    expect(isValidIban("AE07 0331 2345 6789 0123 456")).toBe(true);
    expect(isValidIban("CH93 0076 2011 6238 5295 7")).toBe(true);
    expect(isValidIban("AE07 0331 2345 6789 0123 450")).toBe(false);
    expect(formatIban("ae070331234567890123456")).toBe("AE07 0331 2345 6789 0123 456");
  });
  it("builds links", () => {
    const pm = { user_id: "u", revolut: "olivern", paypal: "olivern", wise: "olin", iban: null, account_name: null, note: null };
    const o = paymentOptions(pm, 25.5, "eur");
    expect(o.find((x) => x.kind === "paypal")?.href).toBe("https://paypal.me/olivern/25.50EUR");
    expect(paymentOptions(pm, 25.5, "AED").find((x) => x.kind === "paypal")?.href).toBe("https://paypal.me/olivern");
    expect(paymentOptions(pm, 1234.6, "JPY").find((x) => x.kind === "paypal")?.href).toBe("https://paypal.me/olivern/1235JPY");
    expect(o.find((x) => x.kind === "revolut")?.href).toBe("https://revolut.me/olivern");
  });
});
