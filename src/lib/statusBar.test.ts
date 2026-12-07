import { describe, expect, it } from "vitest";
import { applyStatusBarColor, statusBarColorFor, STATUS_BAR_BUILDER, STATUS_BAR_PAGE, STATUS_BAR_WHITE } from "./statusBar";

const TRIP = "c8dc3f2a-ebd1-4d57-941d-0e7db561f54f";

describe("statusBarColorFor", () => {
  it("is the page colour on tab pages, the trip home and the AI plan (teal only comes from a hero)", () => {
    for (const p of ["/app/trips", "/app/expenses", "/app/decisions", "/app/more", `/app/trips/${TRIP}`, `/app/trips/${TRIP}/`, `/app/trips/${TRIP}/ai-plan/p1`]) {
      expect(statusBarColorFor(p)).toBe(STATUS_BAR_PAGE);
    }
  });

  it("is white on trip sections, which start with a white header", () => {
    for (const p of [`/app/trips/${TRIP}/expenses`, `/app/trips/${TRIP}/bookings`, `/app/trips/${TRIP}/onboarding`]) {
      expect(statusBarColorFor(p)).toBe(STATUS_BAR_WHITE);
    }
  });

  it("matches the page background on More", () => {
    expect(statusBarColorFor("/app/more")).toBe(STATUS_BAR_PAGE);
  });

  it("matches the trip builder's lighter grey", () => {
    expect(statusBarColorFor("/trips/new")).toBe(STATUS_BAR_BUILDER);
  });
});

describe("applyStatusBarColor", () => {
  it("sets the page colour and theme-color, and restores them", () => {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = "#123456";
    document.head.appendChild(meta);
    document.body.style.backgroundColor = "";

    const restore = applyStatusBarColor("#ffffff");
    expect(meta.getAttribute("content")).toBe("#ffffff");
    expect(document.body.style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(document.documentElement.style.backgroundColor).toBe("rgb(255, 255, 255)");

    restore();
    expect(meta.getAttribute("content")).toBe("#123456");
    expect(document.body.style.backgroundColor).toBe("");
    expect(document.documentElement.style.backgroundColor).toBe("");
    meta.remove();
  });
});
