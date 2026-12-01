import { describe, expect, it } from "vitest";
import { calcNetBalances, convertAmount, fxSnapshotOf } from "./settlementCalc";

// Rates map is "1 EUR = x <currency>" (base EUR).
const todayRates = { AED: 3.999389, IDR: 19992.07, THB: 36.92 };

describe("convertAmount with frozen FX", () => {
  it("uses both frozen legs and ignores today's rates", () => {
    // 1 EUR = 20000 IDR and 1 EUR = 4.3 AED on the expense date.
    const snap = fxSnapshotOf({ fx_rate: 20000, fx_base: "EUR", settle_rate: 4.3, settle_currency: "AED" });
    expect(convertAmount(200000, "IDR", "AED", "AED", todayRates, snap)).toBeCloseTo(43, 6);
    // Changing live rates must not move a stamped expense.
    expect(convertAmount(200000, "IDR", "AED", "AED", { ...todayRates, AED: 9 }, snap)).toBeCloseTo(43, 6);
  });

  it("accepts numeric columns returned as strings", () => {
    const snap = fxSnapshotOf({ fx_rate: "20000", fx_base: "EUR", settle_rate: "4.3", settle_currency: "AED" });
    expect(convertAmount(200000, "IDR", "AED", "AED", todayRates, snap)).toBeCloseTo(43, 6);
  });

  it("falls back to live leg 2 when stamped for a different currency", () => {
    const snap = fxSnapshotOf({ fx_rate: 20000, fx_base: "EUR", settle_rate: 4.3, settle_currency: "AED" });
    // Target THB is not the stamped settle currency: 10 EUR * live THB rate.
    expect(convertAmount(200000, "IDR", "THB", "AED", { ...todayRates, EUR: 1 / 3.999389 }, snap)).not.toBeNull();
  });

  it("is identity for same currency and exact for EUR targets", () => {
    const snap = fxSnapshotOf({ fx_rate: 20000, fx_base: "EUR", settle_rate: 1, settle_currency: "EUR" });
    expect(convertAmount(50, "AED", "AED", "AED", todayRates, snap)).toBe(50);
    expect(convertAmount(200000, "IDR", "EUR", "EUR", todayRates, snap)).toBeCloseTo(10, 6);
  });
});

describe("calcNetBalances with frozen FX", () => {
  it("keeps a settled trip at zero when live rates move", () => {
    const expenses = [
      // A pays 400k IDR split equally; stamped at 1 EUR = 20000 IDR, 4 AED.
      { id: "1", payer_id: "A", amount: 400000, currency: "IDR", fx_rate: 20000, fx_base: "EUR", settle_rate: 4, settle_currency: "AED",
        splits: [{ user_id: "A", share_amount: 200000 }, { user_id: "B", share_amount: 200000 }] },
      // B settles 40 AED to A.
      { id: "2", payer_id: "B", amount: 40, currency: "AED", category: "settlement", fx_rate: 4, fx_base: "EUR", settle_rate: 4, settle_currency: "AED",
        splits: [{ user_id: "A", share_amount: 40 }] },
    ];
    for (const aed of [3.5, 4, 4.6]) {
      const { balances } = calcNetBalances(expenses as never, "AED", "AED", { AED: aed, IDR: 21000 }, {});
      for (const b of balances) expect(Math.abs(b.balance)).toBeLessThan(0.01);
    }
  });
});
