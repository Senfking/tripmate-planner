import { useState } from "react";
import { format, parseISO } from "date-fns";
import { CalendarDays, Flag, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
} from "@/components/ui/drawer";
import { cn } from "@/lib/utils";

interface TripDateEditorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  startDate: string | null;
  endDate: string | null;
  onSave: (start: string | null, end: string | null) => void;
  saving?: boolean;
  /** When the group ended the trip (null = not explicitly ended). */
  endedAt?: string | null;
  /** Show "End trip" (trip has started and isn't over). */
  canEnd?: boolean;
  onEndTrip?: () => void;
  onReopenTrip?: () => void;
  lifecyclePending?: boolean;
}

const toDate = (d: string | null) => (d ? new Date(d + "T00:00:00") : undefined);

export function TripDateEditor({
  open,
  onOpenChange,
  startDate,
  endDate,
  onSave,
  saving,
  endedAt,
  canEnd,
  onEndTrip,
  onReopenTrip,
  lifecyclePending,
}: TripDateEditorProps) {
  const [range, setRange] = useState<{ from?: Date; to?: Date }>(() => ({ from: toDate(startDate), to: toDate(endDate) }));

  // Reset state when drawer opens
  const handleOpenChange = (v: boolean) => {
    if (v) setRange({ from: toDate(startDate), to: toDate(endDate) });
    onOpenChange(v);
  };

  const handleSave = () => {
    const s = range.from ? format(range.from, "yyyy-MM-dd") : null;
    const e = range.to ? format(range.to, "yyyy-MM-dd") : null;
    onSave(s, e);
  };

  const hasChanged =
    (range.from ? format(range.from, "yyyy-MM-dd") : null) !== startDate ||
    (range.to ? format(range.to, "yyyy-MM-dd") : null) !== endDate;

  const showLifecycle = !!endedAt ? !!onReopenTrip : !!(canEnd && onEndTrip);

  return (
    <Drawer open={open} onOpenChange={handleOpenChange}>
      <DrawerContent className="max-h-[94dvh]">
        <div className="overflow-y-auto pb-[env(safe-area-inset-bottom)]">
          <DrawerHeader className="text-left">
            <DrawerTitle className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-[#0D9488]" />
              Trip dates
            </DrawerTitle>
            <DrawerDescription className="text-sm text-muted-foreground">
              {range.from && range.to
                ? `${format(range.from, "EEE d MMM")} – ${format(range.to, "EEE d MMM yyyy")}`
                : range.from
                ? `From ${format(range.from, "EEE d MMM yyyy")} · tap the last day`
                : "Tap the first and last day"}
            </DrawerDescription>
          </DrawerHeader>

          <div className="flex justify-center px-4 pb-2">
            <Calendar
              mode="range"
              selected={range.from ? { from: range.from, to: range.to } : undefined}
              onSelect={(r) => setRange({ from: r?.from, to: r?.to })}
              defaultMonth={range.from}
              numberOfMonths={1}
              className={cn("p-3 pointer-events-auto")}
            />
          </div>

          <div className="space-y-2 px-4 pb-4">
            <Button
              className="h-11 w-full rounded-xl bg-[#0D9488] text-sm font-semibold text-white hover:bg-[#0F766E]"
              disabled={!range.from || saving || !hasChanged}
              onClick={handleSave}
            >
              {saving ? "Saving…" : "Save dates"}
            </Button>
            {(startDate || endDate) && (
              <Button
                variant="ghost"
                className="h-10 w-full rounded-xl text-sm text-muted-foreground"
                onClick={() => onSave(null, null)}
                disabled={saving}
              >
                Clear dates
              </Button>
            )}
          </div>

          {showLifecycle && (
            <div className="mx-4 mb-6 rounded-2xl border border-border p-3.5">
              {endedAt ? (
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold text-foreground">Trip ended</p>
                    <p className="text-[12.5px] text-muted-foreground">
                      Marked as ended on {format(parseISO(endedAt), "d MMM yyyy")}.
                    </p>
                  </div>
                  <Button variant="outline" className="h-9 shrink-0 rounded-full px-3.5 text-[13px]" onClick={onReopenTrip} disabled={lifecyclePending}>
                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reopen
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold text-foreground">Back home?</p>
                    <p className="text-[12.5px] leading-snug text-muted-foreground">
                      End the trip to move it to past trips and settle up. You can reopen it anytime.
                    </p>
                  </div>
                  <Button variant="outline" className="h-9 shrink-0 rounded-full px-3.5 text-[13px]" onClick={onEndTrip} disabled={lifecyclePending}>
                    <Flag className="mr-1.5 h-3.5 w-3.5" /> End trip
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
