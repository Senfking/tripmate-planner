import { format, isValid, parseISO, differenceInCalendarDays } from "date-fns";
import { Plane } from "lucide-react";
import { cn } from "@/lib/utils";

type Data = Record<string, unknown> | null;

export const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export function parseDate(v: unknown) {
  const s = str(v);
  if (!s) return null;
  const iso = parseISO(s);
  if (isValid(iso)) return iso;
  // Extracted bookings sometimes carry human dates ("03 December 2026, 15:00").
  const loose = new Date(s.split(",")[0]);
  return isValid(loose) ? loose : null;
}

/** Display title for a booking: prefer the extracted title over a raw file name. */
export function bookingTitle(fileTitle: string | null | undefined, data: Record<string, unknown> | null) {
  const extracted = data ? str(data.title) : null;
  const t = str(fileTitle);
  if (extracted && (!t || /\.(pdf|png|jpe?g|webp|heic)$/i.test(t))) return extracted;
  return t ?? extracted ?? "Booking";
}

/** "Dubai (DXB)" -> { code: "DXB", city: "Dubai" } */
export function splitPlace(v: unknown) {
  const s = str(v);
  if (!s) return null;
  const m = s.match(/^(.*?)\s*\(([A-Z]{3})\)\s*$/);
  if (m) return { code: m[2], city: m[1] || m[2] };
  if (/^[A-Z]{3}$/.test(s)) return { code: s, city: s };
  return { code: null, city: s };
}

function RefChip({ value }: { value: string | null }) {
  if (!value) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-background px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-foreground ring-1 ring-border">
      <span className="font-sans font-medium text-muted-foreground">Ref</span> {value}
    </span>
  );
}

function FlightVisual({ data }: { data: Record<string, unknown> }) {
  const from = splitPlace(data.departure);
  const to = splitPlace(data.destination);
  if (!from && !to) return null;
  const date = parseDate(data.flight_date);
  const dep = str(data.departure_time);
  const arr = str(data.arrival_time);
  const ref = str(data.booking_reference);
  return (
    <div className="mt-2.5 rounded-xl bg-muted/50 p-3 ring-1 ring-border">
      <div className="flex items-center gap-2">
        <div className="min-w-0">
          <p className="text-[22px] font-bold leading-none tracking-tight text-foreground">{from?.code ?? "—"}</p>
          <p className="mt-1 truncate text-[11px] text-muted-foreground">{from?.city ?? ""}</p>
        </div>
        <div className="relative flex flex-1 items-center px-1">
          <span className="h-px flex-1 border-t border-dashed border-muted-foreground/30" />
          <span className="mx-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-foreground text-background">
            <Plane className="h-3.5 w-3.5 rotate-45" />
          </span>
          <span className="h-px flex-1 border-t border-dashed border-muted-foreground/30" />
        </div>
        <div className="min-w-0 text-right">
          <p className="text-[22px] font-bold leading-none tracking-tight text-foreground">{to?.code ?? "—"}</p>
          <p className="mt-1 truncate text-[11px] text-muted-foreground">{to?.city ?? ""}</p>
        </div>
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2 text-[11px]">
        <span className="font-medium text-foreground">
          {date ? format(date, "EEE d MMM") : "Date not set"}
          {(dep || arr) && <span className="text-muted-foreground"> · {dep ?? "?"}{arr ? ` → ${arr}` : ""}</span>}
        </span>
        <RefChip value={ref} />
      </div>
    </div>
  );
}

function DateBlock({ d, label, tone }: { d: Date; label: string; tone: "amber" | "emerald" }) {
  return (
    <div className="w-[3.75rem] shrink-0 overflow-hidden rounded-lg bg-background text-center ring-1 ring-border" data-tone={tone}>
      <p className="bg-foreground py-0.5 text-[9px] font-semibold uppercase tracking-wider text-background">
        {format(d, "MMM")}
      </p>
      <p className="pt-0.5 text-[18px] font-bold leading-tight text-foreground">{format(d, "d")}</p>
      <p className="pb-1 text-[9px] font-medium text-muted-foreground">{label} · {format(d, "EEE")}</p>
    </div>
  );
}

function StayVisual({ data, kind }: { data: Record<string, unknown>; kind: "hotel" | "activity" }) {
  const start = parseDate(data.check_in);
  const end = parseDate(data.check_out);
  if (!start) return null;
  const tone = kind === "hotel" ? "amber" : "emerald";
  const nights = end ? differenceInCalendarDays(end, start) : null;
  const span = nights == null
    ? null
    : kind === "hotel"
    ? `${nights} night${nights === 1 ? "" : "s"}`
    : `${nights + 1} day${nights === 0 ? "" : "s"}`;
  const ref = str(data.booking_reference);
  const price = str(data.total_price);
  return (
    <div className="mt-2.5 flex items-center gap-2.5">
      <DateBlock d={start} label={kind === "hotel" ? "In" : "From"} tone={tone} />
      {end && (
        <>
          <div className="flex flex-1 flex-col items-center">
            <span className="text-[10px] font-semibold text-muted-foreground">{span}</span>
            <span className="mt-1 h-px w-full bg-border" />
          </div>
          <DateBlock d={end} label={kind === "hotel" ? "Out" : "To"} tone={tone} />
        </>
      )}
      <div className="ml-auto flex min-w-0 flex-col items-end gap-1 pl-1">
        <RefChip value={ref} />
        {price && <span className="truncate text-[11px] font-semibold text-foreground">{price}</span>}
      </div>
    </div>
  );
}

/** Visual summary for the collapsed booking card; null when there is nothing structured to show. */
export function BookingVisual({ type, data }: { type: string; data: Data }) {
  if (!data) return null;
  if (type === "flight") return <FlightVisual data={data} />;
  if (type === "hotel") return <StayVisual data={data} kind="hotel" />;
  if (type === "activity") return <StayVisual data={data} kind="activity" />;
  return null;
}

/** Whether BookingVisual renders something for this booking (callers hide the text summary). */
export function hasBookingVisual(type: string, data: Data) {
  if (!data) return false;
  if (type === "flight") return !!(str(data.departure) || str(data.destination));
  if (type === "hotel" || type === "activity") return !!parseDate(data.check_in);
  return false;
}
