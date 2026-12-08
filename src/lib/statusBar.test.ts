import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyPageBackground,
  getStatusBarHeaderColor,
  isLightColor,
  setStatusBarHeaderColor,
  setThemeColor,
  statusBarColorFor,
  subscribeStatusBarHeader,
  STATUS_BAR_BUILDER,
  STATUS_BAR_PAGE,
  STATUS_BAR_PHOTO,
  STATUS_BAR_TEAL,
  STATUS_BAR_WHITE,
} from "./statusBar";

const TRIP = "c8dc3f2a-ebd1-4d57-941d-0e7db561f54f";

describe("statusBarColorFor", () => {
  it("is the page colour on tab pages, the trip home and the AI plan (teal and photo come from headers)", () => {
    for (const p of ["/app/trips", "/app/expenses", "/app/decisions", "/app/more", `/app/trips/${TRIP}`, `/app/trips/${TRIP}/`, `/app/trips/${TRIP}/ai-plan/p1`]) {
      expect(statusBarColorFor(p)).toBe(STATUS_BAR_PAGE);
    }
  });

  it("is white on trip sections, which start with a white header", () => {
    for (const p of [`/app/trips/${TRIP}/expenses`, `/app/trips/${TRIP}/bookings`, `/app/trips/${TRIP}/onboarding`]) {
      expect(statusBarColorFor(p)).toBe(STATUS_BAR_WHITE);
    }
  });

  it("matches the trip builder's lighter grey", () => {
    expect(statusBarColorFor("/trips/new")).toBe(STATUS_BAR_BUILDER);
  });
});

describe("isLightColor", () => {
  it("needs the dark clock on the light colours and the white clock on teal and the photo", () => {
    expect(isLightColor(STATUS_BAR_PAGE)).toBe(true);
    expect(isLightColor(STATUS_BAR_WHITE)).toBe(true);
    expect(isLightColor(STATUS_BAR_BUILDER)).toBe(true);
    expect(isLightColor(STATUS_BAR_TEAL)).toBe(false);
    expect(isLightColor(STATUS_BAR_PHOTO)).toBe(false);
  });
});

describe("header colour", () => {
  it("notifies subscribers once per change", () => {
    const seen: (string | null)[] = [];
    const off = subscribeStatusBarHeader(() => seen.push(getStatusBarHeaderColor()));
    setStatusBarHeaderColor(STATUS_BAR_TEAL);
    setStatusBarHeaderColor(STATUS_BAR_TEAL);
    setStatusBarHeaderColor(null);
    off();
    setStatusBarHeaderColor(STATUS_BAR_PHOTO);
    setStatusBarHeaderColor(null);
    expect(seen).toEqual([STATUS_BAR_TEAL, null]);
  });
});

describe("setThemeColor", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  });

  function addMeta(content: string) {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = content;
    document.head.appendChild(meta);
    return meta;
  }

  it("sets light colours at once", () => {
    const meta = addMeta("#123456");
    setThemeColor(STATUS_BAR_WHITE);
    expect(meta.getAttribute("content")).toBe(STATUS_BAR_WHITE);
  });

  it("holds a dark colour back until the app has been open a moment, so launch is always light", () => {
    vi.useFakeTimers();
    vi.spyOn(performance, "now").mockReturnValue(100);
    const meta = addMeta(STATUS_BAR_PAGE);
    setThemeColor(STATUS_BAR_TEAL);
    expect(meta.getAttribute("content")).toBe(STATUS_BAR_PAGE);
    vi.advanceTimersByTime(800);
    expect(meta.getAttribute("content")).toBe(STATUS_BAR_TEAL);
  });

  it("drops a held-back dark colour when a light one follows", () => {
    vi.useFakeTimers();
    vi.spyOn(performance, "now").mockReturnValue(100);
    const meta = addMeta(STATUS_BAR_PAGE);
    setThemeColor(STATUS_BAR_PHOTO);
    setThemeColor(STATUS_BAR_WHITE);
    vi.advanceTimersByTime(2000);
    expect(meta.getAttribute("content")).toBe(STATUS_BAR_WHITE);
  });

  it("sets dark colours at once later on", () => {
    vi.spyOn(performance, "now").mockReturnValue(5000);
    const meta = addMeta(STATUS_BAR_PAGE);
    setThemeColor(STATUS_BAR_PHOTO);
    expect(meta.getAttribute("content")).toBe(STATUS_BAR_PHOTO);
  });
});

describe("applyPageBackground", () => {
  it("sets the page colour and restores it", () => {
    document.body.style.backgroundColor = "";
    const restore = applyPageBackground("#ffffff");
    expect(document.body.style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(document.documentElement.style.backgroundColor).toBe("rgb(255, 255, 255)");
    restore();
    expect(document.body.style.backgroundColor).toBe("");
    expect(document.documentElement.style.backgroundColor).toBe("");
  });
});
