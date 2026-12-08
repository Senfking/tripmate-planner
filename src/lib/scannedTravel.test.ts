import { describe, expect, it } from "vitest";
import { legDirections, parseScannedTravel, travelTitle, travelToBookingData } from "./scannedTravel";

// The Bangkok Airways ticket that was dated on the purchase day.
const bangkokAirways = [
  {
    kind: "flight", title: null, provider: "Bangkok Airways", reference: "X7K2QP", number: "PG123",
    from: "Bangkok (BKK)", to: "Koh Samui (USM)", date: "2026-12-10", end_date: null,
    depart_time: "08:05", arrive_time: "09:10", arrives_next_day: false,
  },
  {
    kind: "flight", title: null, provider: "Bangkok Airways", reference: "X7K2QP", number: "PG182",
    from: "Koh Samui (USM)", to: "Bangkok (BKK)", date: "2026-12-15", end_date: null,
    depart_time: "20:40", arrive_time: null, arrives_next_day: null,
  },
];

describe("parseScannedTravel", () => {
  it("keeps well-formed legs", () => {
    const legs = parseScannedTravel(bangkokAirways);
    expect(legs).toHaveLength(2);
    expect(legs[0]).toMatchObject({ kind: "flight", number: "PG123", date: "2026-12-10", depart_time: "08:05" });
    expect(legs[1].arrives_next_day).toBe(false);
  });

  it("drops entries without a date, unknown kinds and malformed values", () => {
    const legs = parseScannedTravel([
      { kind: "flight", date: null, end_date: null },
      { kind: "spaceship", date: "2026-12-10" },
      { kind: "hotel", date: "10/12/2026", end_date: "2026-12-14", depart_time: "25:99" },
      "nonsense",
      null,
    ]);
    expect(legs).toHaveLength(1);
    expect(legs[0]).toMatchObject({ kind: "hotel", date: null, end_date: "2026-12-14", depart_time: null });
  });

  it("returns nothing for a missing or non-array field", () => {
    expect(parseScannedTravel(undefined)).toEqual([]);
    expect(parseScannedTravel({ kind: "flight" })).toEqual([]);
  });
});

describe("travelToBookingData", () => {
  it("puts a flight leg on its travel date, never with a check-out", () => {
    const [leg] = parseScannedTravel(bangkokAirways);
    const bd = travelToBookingData(leg, { direction: "outbound", totalPrice: "AED 2,118.01" });
    expect(bd).toMatchObject({
      booking_type: "flight",
      title: "Bangkok Airways PG123",
      flight_date: "2026-12-10",
      check_in: "2026-12-10",
      check_out: null,
      departure: "Bangkok (BKK)",
      destination: "Koh Samui (USM)",
      departure_time: "08:05",
      arrival_time: "09:10",
      direction: "outbound",
      total_price: "AED 2,118.01",
    });
  });

  it("marks a next-day arrival the way the itinerary reads it", () => {
    const [leg] = parseScannedTravel([{ ...bangkokAirways[0], arrive_time: "00:50", arrives_next_day: true }]);
    expect(travelToBookingData(leg).arrival_time).toBe("00:50 +1 day");
  });

  it("gives a hotel a check-in and check-out", () => {
    const [stay] = parseScannedTravel([
      { kind: "hotel", title: "Hotel Indigo", to: "Bangkok", date: "2026-12-04", end_date: "2026-12-08" },
    ]);
    expect(travelToBookingData(stay)).toMatchObject({
      booking_type: "hotel", check_in: "2026-12-04", check_out: "2026-12-08", flight_date: null, destination: "Bangkok",
    });
  });
});

describe("legDirections", () => {
  it("calls the leg back to the first origin the return", () => {
    expect(legDirections(parseScannedTravel(bangkokAirways))).toEqual(["outbound", "return"]);
  });

  it("leaves a single leg and non-travel entries alone", () => {
    expect(legDirections(parseScannedTravel([bangkokAirways[0]]))).toEqual([null]);
    const mixed = parseScannedTravel([
      bangkokAirways[0],
      { kind: "hotel", title: "Villa", date: "2026-12-10", end_date: "2026-12-12" },
      bangkokAirways[1],
    ]);
    expect(legDirections(mixed)).toEqual(["outbound", null, "return"]);
  });
});

describe("travelTitle", () => {
  it("prefers the printed name, then airline + number", () => {
    const [leg] = parseScannedTravel(bangkokAirways);
    expect(travelTitle(leg)).toBe("Bangkok Airways PG123");
    expect(travelTitle({ ...leg, title: "My flight" })).toBe("My flight");
  });
});
