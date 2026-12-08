import * as React from "react";
import { ChevronLeft, ChevronRight, ChevronDown } from "lucide-react";
import { DayPicker, CaptionProps, useNavigation } from "react-day-picker";
import { setMonth, setYear } from "date-fns";

import { cn } from "@/lib/utils";

const MONTH_SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const MONTH_LONG = ["January","February","March","April","May","June","July","August","September","October","November","December"];

const navButton = cn(
  "inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors",
  "hover:bg-accent hover:text-foreground active:scale-95 disabled:pointer-events-none disabled:opacity-30",
);

/**
 * Month header: ‹ December 2026 ▾ ›. The arrows step a month; tapping the
 * label opens a month grid with its own year arrows, so any month in any
 * year is two taps away.
 */
function MonthCaption({ displayMonth }: CaptionProps) {
  const { goToMonth, nextMonth, previousMonth } = useNavigation();
  const [picking, setPicking] = React.useState(false);
  const [year, setYearState] = React.useState(displayMonth.getFullYear());

  React.useEffect(() => {
    setYearState(displayMonth.getFullYear());
  }, [displayMonth]);

  if (picking) {
    return (
      <div className="pb-1" data-picking="true">
        <div className="flex items-center justify-between pb-2">
          <button type="button" aria-label="Previous year" className={navButton} onClick={() => setYearState((y) => y - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setPicking(false)}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-sm font-semibold text-foreground hover:bg-accent"
          >
            {year}
            <ChevronDown className="h-3.5 w-3.5 rotate-180 text-muted-foreground" />
          </button>
          <button type="button" aria-label="Next year" className={navButton} onClick={() => setYearState((y) => y + 1)}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {MONTH_SHORT.map((m, i) => {
            const active = i === displayMonth.getMonth() && year === displayMonth.getFullYear();
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  goToMonth(setMonth(setYear(displayMonth, year), i));
                  setPicking(false);
                }}
                className={cn(
                  "h-11 rounded-xl text-sm font-medium transition-colors",
                  active ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-accent",
                )}
              >
                {m}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between">
      <button
        type="button"
        aria-label="Previous month"
        className={navButton}
        disabled={!previousMonth}
        onClick={() => previousMonth && goToMonth(previousMonth)}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => setPicking(true)}
        aria-label="Choose month and year"
        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-sm font-semibold text-foreground transition-colors hover:bg-accent"
      >
        {MONTH_LONG[displayMonth.getMonth()]} {displayMonth.getFullYear()}
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
      </button>
      <button
        type="button"
        aria-label="Next month"
        className={navButton}
        disabled={!nextMonth}
        onClick={() => nextMonth && goToMonth(nextMonth)}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

function Calendar({ className, classNames, showOutsideDays = true, ...props }: CalendarProps) {
  // The soft band behind selected days only makes sense for a range.
  const isRange = props.mode === "range";
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("p-3 bg-white dark:bg-card rounded-xl", className)}
      classNames={{
        months: "flex flex-col sm:flex-row space-y-4 sm:space-x-4 sm:space-y-0",
        // While the month grid is open, hide the days under it.
        month: "space-y-4 [&:has([data-picking=true])>table]:hidden",
        caption: "flex justify-center pt-1 relative items-center",
        caption_label: "text-sm font-medium",
        nav: "space-x-1 flex items-center",
        nav_button: cn(
          "inline-flex items-center justify-center",
          "h-8 w-8 bg-transparent rounded-full border border-border p-0",
          "text-muted-foreground hover:bg-accent hover:text-foreground transition-colors",
        ),
        nav_button_previous: "absolute left-1",
        nav_button_next: "absolute right-1",
        table: "w-full border-collapse space-y-1",
        head_row: "flex",
        head_cell: "text-muted-foreground rounded-md w-9 font-normal text-[0.8rem]",
        row: "flex w-full mt-2",
        cell: cn(
          "h-9 w-9 text-center text-sm p-0 relative",
          isRange && [
            "[&:has([aria-selected].day-range-end)]:rounded-r-xl",
            "[&:has([aria-selected].day-outside)]:bg-primary/5",
            "[&:has([aria-selected])]:bg-primary/10",
            "first:[&:has([aria-selected])]:rounded-l-xl",
            "last:[&:has([aria-selected])]:rounded-r-xl",
          ],
          "focus-within:relative focus-within:z-20",
        ),
        day: cn(
          "h-9 w-9 p-0 font-normal rounded-xl transition-colors",
          "hover:bg-primary/10 hover:text-foreground",
          "focus:outline-none focus:ring-2 focus:ring-primary/40 focus:ring-offset-1",
          "aria-selected:opacity-100",
        ),
        day_range_end: "day-range-end",
        day_selected: cn(
          "bg-primary text-primary-foreground",
          "hover:bg-primary hover:text-primary-foreground",
          "focus:bg-primary focus:text-primary-foreground",
          "rounded-xl",
        ),
        day_today: "bg-primary/12 text-foreground font-medium",
        day_outside:
          "day-outside text-muted-foreground opacity-50 aria-selected:bg-primary/5 aria-selected:text-muted-foreground aria-selected:opacity-30",
        day_disabled: "text-muted-foreground opacity-50",
        day_range_middle: "aria-selected:bg-primary/10 aria-selected:text-foreground",
        day_hidden: "invisible",
        ...classNames,
      }}
      components={{
        Caption: MonthCaption,
        IconLeft: ({ ..._props }: any) => <ChevronLeft className="h-4 w-4" />,
        IconRight: ({ ..._props }: any) => <ChevronRight className="h-4 w-4" />,
      }}
      {...props}
    />
  );
}
Calendar.displayName = "Calendar";

export { Calendar };
