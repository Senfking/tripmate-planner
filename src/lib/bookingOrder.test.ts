import { describe, expect, it } from "vitest";
import { orderBookings } from "./bookingOrder";

const b = (id: string, type: string, data: Record<string, unknown> | null, created = "2026-01-01T00:00:00Z") =>
  ({ id, type, created_at: created, booking_data: data });

describe("orderBookings", () => {
  const now = new Date("2026-12-10T12:00:00");

  it("puts the next booking first and past ones apart, most recent first", () => {
    const { current, past } = orderBookings([
      b("later", "flight", { flight_date: "2026-12-20" }),
      b("old", "flight", { flight_date: "2026-11-01" }),
      b("next", "flight", { flight_date: "2026-12-12" }),
      b("older", "flight", { flight_date: "2026-10-01" }),
    ], now);
    expect(current.map((x) => x.id)).toEqual(["next", "later"]);
    expect(past.map((x) => x.id)).toEqual(["old", "older"]);
  });

  it("keeps a stay that is still running as current", () => {
    const { current, past } = orderBookings([
      b("stay", "hotel", { check_in: "2026-12-04", check_out: "2026-12-12" }),
    ], now);
    expect(current.map((x) => x.id)).toEqual(["stay"]);
    expect(past).toEqual([]);
  });

  it("orders same-day flights by departure time and puts undated ones after dated", () => {
    const { current } = orderBookings([
      b("undated", "flight", null),
      b("evening", "flight", { flight_date: "2026-12-15", departure_time: "19:40" }),
      b("morning", "flight", { flight_date: "2026-12-15", departure_time: "07:05" }),
    ], now);
    expect(current.map((x) => x.id)).toEqual(["morning", "evening", "undated"]);
  });
});
