import { differenceInCalendarDays, format, isSameMonth, startOfDay } from "date-fns";
import { ChevronRight, Hotel, Plane, Plus, Ticket, Car, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { parseDate, splitPlace, str } from "@/components/bookings/BookingVisual";

type Attachment = {
  id: string;
  type: string;
  title: string | null;
  booking_data: unknown;
};

type Item = {
  id: string;
  kind: "flight" | "hotel" | "activity" | "transport";
  title: string;
  start: Date;
  end: Date | null;
  data: Record<string, unknown>;
};

const KIND = {
  flight: { icon: Plane, dot: "bg-sky-500", soft: "bg-sky-500/10 text-sky-600", line: "from-sky-400" },
  hotel: { icon: Hotel, dot: "bg-amber-500", soft: "bg-amber-500/10 text-amber-600", line: "from-amber-400" },
  activity: { icon: Ticket, dot: "bg-emerald-500", soft: "bg-emerald-500/10 text-emerald-600", line: "from-emerald-400" },
  transport: { icon: Car, dot: "bg-violet-500", soft: "bg-violet-500/10 text-violet-600", line: "from-violet-400" },
} as const;

/** Bookings with a usable date, in chronological order. */
export function buildTimeline(attachments: Attachment[] | undefined): Item[] {
  const items: Item[] = [];
  for (const a of attachments ?? []) {
    const data = (a.booking_data && typeof a.booking_data === "object" ? a.booking_data : null) as Record<string, unknown> | null;
    if (!data) continue;
    const kind = a.type as Item["kind"];
    if (!(kind in KIND)) continue;
    const start = kind === "flight" || kind === "transport"
      ? parseDate(data.flight_date) ?? parseDate(data.check_in)
      : parseDate(data.check_in) ?? parseDate(data.flight_date);
    if (!start) continue;
    const end = kind === "hotel" || kind === "activity" ? parseDate(data.check_out) : null;
    items.push({ id: a.id, kind, title: str(a.title) ?? str(data.title) ?? "Booking", start, end, data });
  }
  return items.sort((x, y) => x.start.getTime() - y.start.getTime() || (x.kind === "flight" ? -1 : 1));
}

function relativeLabel(item: Item, today: Date) {
  const d = differenceInCalendarDays(item.start, today);
  if (item.end && d <= 0 && differenceInCalendarDays(item.end, today) >= 0) return "Now";
  if (d === 0) return "Today";
  if (d === 1) return "Tomorrow";
  if (d > 1 && d < 60) return `In ${d} days`;
  if (d < 0) return "Done";
  return null;
}

function dateRange(item: Item) {
  if (!item.end) return format(item.start, "EEE d MMM");
  const sameMonth = isSameMonth(item.start, item.end);
  return `${format(item.start, sameMonth ? "d" : "d MMM")} – ${format(item.end, "d MMM")}`;
}

function Detail({ item }: { item: Item }) {
  const { data } = item;
  if (item.kind === "flight") {
    const from = splitPlace(data.departure);
    const to = splitPlace(data.destination);
    const dep = str(data.departure_time);
    const arr = str(data.arrival_time);
    if (!from && !to) return null;
    return (
      <div className="mt-1.5 flex items-center gap-2 text-[13px]">
        <span className="font-bold tracking-tight text-foreground">{from?.code ?? from?.city ?? "?"}</span>
        {dep && <span className="text-muted-foreground tabular-nums">{dep}</span>}
        <span className="relative mx-0.5 h-px flex-1 border-t border-dashed border-sky-300">
          <Plane className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-card text-sky-500" />
        </span>
        <span className="font-bold tracking-tight text-foreground">{to?.code ?? to?.city ?? "?"}</span>
        {arr && <span className="text-muted-foreground tabular-nums">{arr}</span>}
      </div>
    );
  }
  const nights = item.end ? differenceInCalendarDays(item.end, item.start) : null;
  const ref = str(data.booking_reference);
  const span = nights == null ? null : item.kind === "hotel" ? `${nights} night${nights === 1 ? "" : "s"}` : `${nights + 1} day${nights === 0 ? "" : "s"}`;
  if (!span && !ref) return null;
  return (
    <p className="mt-1 text-[12px] text-muted-foreground">
      {[span, ref ? `Ref ${ref}` : null].filter(Boolean).join(" · ")}
    </p>
  );
}

type Props = {
  attachments: Attachment[] | undefined;
  loading?: boolean;
  onOpenBookings: () => void;
  onAddBooking: () => void;
};

/** "Your trip" timeline on the dashboard: flights, stays and tickets in date order. */
export function TripTimeline({ attachments, loading, onOpenBookings, onAddBooking }: Props) {
  const today = startOfDay(new Date());
  const all = buildTimeline(attachments);
  // Hide finished items unless the whole trip is in the past.
  const upcoming = all.filter((i) => differenceInCalendarDays(i.end ?? i.start, today) >= 0);
  const items = (upcoming.length > 0 ? upcoming : all).slice(0, 4);
  const hidden = (upcoming.length > 0 ? upcoming : all).length - items.length;
  const undated = (attachments?.length ?? 0) - all.length;

  if (loading && !attachments) {
    return <div className="h-40 animate-pulse rounded-2xl bg-muted/60" />;
  }

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#0D9488]/30 bg-[#0D9488]/[0.03] p-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#0D9488]/10">
            <Plane className="h-5 w-5 rotate-45 text-[#0D9488]" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-foreground">Your trip timeline</p>
            <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
              Upload flight, hotel or ticket confirmations and Junto lays out your trip day by day.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onAddBooking}
          className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#0D9488] text-[13px] font-semibold text-white transition-transform active:scale-[0.98]"
        >
          <Upload className="h-4 w-4" /> Add a booking
        </button>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_2px_14px_rgba(15,23,42,0.06)]">
      <div className="flex items-center justify-between px-4 pt-3.5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {upcoming.length > 0 ? "Up next" : "Your trip"}
        </p>
        <button type="button" onClick={onOpenBookings} className="flex items-center gap-0.5 text-[12px] font-medium text-[#0D9488]">
          All bookings <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <ol className="relative px-4 pb-1 pt-2">
        {items.map((item, idx) => {
          const k = KIND[item.kind];
          const Icon = k.icon;
          const rel = relativeLabel(item, today);
          const last = idx === items.length - 1;
          return (
            <li key={item.id} className="rx-fade-up relative" style={{ animationDelay: `${120 + idx * 70}ms` }}>
              <button type="button" onClick={onOpenBookings} className="flex w-full gap-3 py-2.5 text-left">
                {/* Rail */}
                <span className="relative flex w-9 shrink-0 justify-center">
                  <span className={cn("relative z-10 flex h-9 w-9 items-center justify-center rounded-xl", k.soft)}>
                    <Icon className={cn("h-[18px] w-[18px]", item.kind === "flight" && "rotate-45")} />
                  </span>
                  {!last && <span className="absolute left-1/2 top-10 -bottom-3 w-px -translate-x-1/2 bg-border" />}
                </span>
                {/* Body */}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="text-[12px] font-medium text-muted-foreground">{dateRange(item)}</span>
                    {rel && (
                      <span className={cn(
                        "rounded-full px-1.5 py-px text-[10px] font-semibold",
                        rel === "Now" || rel === "Today" ? "bg-[#0D9488] text-white" : rel === "Done" ? "bg-muted text-muted-foreground" : "bg-[#0D9488]/10 text-[#0D9488]",
                      )}>
                        {rel}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-[14.5px] font-semibold text-foreground">{item.title}</span>
                  <Detail item={item} />
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="flex items-center justify-between border-t border-border px-4 py-2.5">
        <span className="text-[12px] text-muted-foreground">
          {hidden > 0 ? `+${hidden} more` : undated > 0 ? `+${undated} other doc${undated === 1 ? "" : "s"}` : `${all.length} booking${all.length === 1 ? "" : "s"}`}
        </span>
        <button type="button" onClick={onAddBooking} className="flex items-center gap-1 text-[12px] font-semibold text-[#0D9488]">
          <Plus className="h-3.5 w-3.5" /> Add booking
        </button>
      </div>
    </div>
  );
}
