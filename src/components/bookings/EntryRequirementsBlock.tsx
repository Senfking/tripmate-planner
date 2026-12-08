import { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  useEntryReqAcks,
  useAcknowledgeEntryReq,
  useUnacknowledgeEntryReq,
  type EntryRequirementDoc,
} from "@/hooks/useEntryRequirements";
import { useMyEntryRequirements, pendingRequiredDocs } from "@/hooks/useMyEntryRequirements";
import { isPassportDoc, withVerifiedEntryForm, entryFormFor } from "@/lib/entryForms";
import { COUNTRIES } from "@/lib/countries";
import { Skeleton } from "@/components/ui/skeleton";
import { AllClearPanel } from "@/components/entry-requirements/AllClearPanel";
import {
  AlertCircle,
  ExternalLink,
  FileText,
  ShieldCheck,
  Check,
  Upload,
  Loader2,
  Globe,
  ChevronRight,
  Clock,
  BadgeCheck,
} from "lucide-react";
import { format } from "date-fns";
import { RowIcon } from "@/components/ui/RowIcon";
import { cn } from "@/lib/utils";
import { StatusChip, type ChipTone } from "@/components/ui/StatusChip";

interface Props {
  tripId: string;
  onUploadForRequirement: (requirementName: string) => void;
  /** Requirement names (lower case) that already have a document in Bookings. */
  uploadedNames?: Set<string>;
}

function countryName(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const match = COUNTRIES.find((c) => c.code === iso.toUpperCase());
  return match?.name ?? iso.toUpperCase();
}

const VISA_CHIP: Record<string, { label: string; tone: ChipTone }> = {
  no: { label: "No visa needed", tone: "positive" },
  yes: { label: "Visa needed", tone: "critical" },
  depends: { label: "Visa depends on your stay", tone: "attention" },
};

export function EntryRequirementsBlock({ tripId, onUploadForRequirement, uploadedNames }: Props) {
  const { query, destIso, hasDestIso, hasNationality, primaryNationality, nationalities } = useMyEntryRequirements(tripId);
  const { isLoading, isError, refetch, isFetching } = query;
  // If the AI check fails, a verified arrival card (TDAC, SG Arrival Card...)
  // still shows: it doesn't depend on the AI.
  const verifiedOnly = useMemo(
    () => (entryFormFor(destIso, nationalities) ? withVerifiedEntryForm({}, destIso, nationalities) : undefined),
    [destIso, nationalities],
  );
  const data = query.data ?? (isError ? verifiedOnly : undefined);

  const { data: acks } = useEntryReqAcks(tripId);
  const ackMutation = useAcknowledgeEntryReq(tripId);
  const unackMutation = useUnacknowledgeEntryReq(tripId);

  const ackedNames = useMemo(
    () => new Set((acks ?? []).map((a) => a.requirement_name.toLowerCase())),
    [acks],
  );
  const doneNames = useMemo(() => {
    const set = new Set(ackedNames);
    uploadedNames?.forEach((n) => set.add(n));
    return set;
  }, [ackedNames, uploadedNames]);

  const destName = countryName(destIso);

  // Empty state: no destination country ISO — make it visible (was silent before)
  if (!hasDestIso) {
    return (
      <Link
        to={`/app/trips/${tripId}`}
        className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-[0_1px_8px_rgba(15,23,42,0.05)] transition-transform active:scale-[0.995]"
      >
        <RowIcon icon={Globe} tone="emerald" />
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold text-foreground">Add the destination country</span>
          <span className="block text-[12px] leading-snug text-muted-foreground">
            Then Junto can check which visas and documents each of you needs. Set it on the trip page.
          </span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/50" />
      </Link>
    );
  }

  // Empty state: destination set but user has no nationality
  if (!hasNationality) {
    return (
      <div className="rounded-lg bg-muted/40 px-3 py-2.5 text-[12.5px] text-muted-foreground leading-snug">
        Add your nationality to see personalized entry requirements.{" "}
        <Link
          to="/app/more?edit=nationality"
          className="font-medium text-[#0D9488] hover:underline"
        >
          Set nationality →
        </Link>
      </div>
    );
  }

  // Loading
  if (isLoading) {
    return (
      <div className="space-y-2">
        <div className="rounded-lg bg-muted/40 px-3 py-2">
          <Skeleton className="h-3 w-3/4" />
          <Skeleton className="mt-1.5 h-2.5 w-1/2" />
        </div>
        {[0, 1].map((i) => (
          <div key={i} className="rounded-lg border border-border/60 border-l-4 border-l-[#0D9488] bg-card p-3">
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="mt-2 h-2.5 w-full" />
            <Skeleton className="mt-1 h-2.5 w-4/5" />
          </div>
        ))}
      </div>
    );
  }

  // Error (and nothing verified to show instead)
  if (isError && !data) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12.5px] text-amber-900 leading-snug dark:bg-amber-950/30 dark:border-amber-900 dark:text-amber-200">
        <div className="flex items-start gap-2">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            Couldn't load AI entry requirements.{" "}
            <button
              type="button"
              onClick={() => refetch()}
              className="font-medium underline hover:no-underline"
            >
              Try again
            </button>
            .
          </div>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const docs: EntryRequirementDoc[] = data.documents_needed ?? [];
  const summary = data.summary;
  const embassy = data.embassy_url;
  const confidence = data.confidence ?? "unknown";
  const disclaimerText =
    data.disclaimer ??
    "AI-generated guidance, not legal advice. Visa rules change frequently. Always verify with the embassy or official source before booking.";

  const passportDoc = docs.find(isPassportDoc);
  const listed = docs.filter((d) => !isPassportDoc(d));
  const required = listed.filter((d) => d.mandatory);
  const todo = pendingRequiredDocs(docs, doneNames);
  const done = required.filter((d) => doneNames.has(d.name.toLowerCase()));
  const optional = listed.filter((d) => !d.mandatory && !doneNames.has(d.name.toLowerCase()));
  const optionalDone = listed.filter((d) => !d.mandatory && doneNames.has(d.name.toLowerCase()));
  const hasAiDocs = listed.some((d) => !d.verified);

  // "All clear" only when there is truly nothing to do: no visa, no arrival
  // card or pre-arrival form, no required document beyond the passport.
  const isAllClear = data.visa_required === "no" && !data.entry_form_required && required.length === 0;

  if (isAllClear) {
    return (
      <AllClearPanel
        destName={destName}
        nationality={primaryNationality ?? null}
        passportValidity={data.passport_validity}
        summary={summary}
        embassy={embassy}
        additionalNotes={data.additional_notes}
        disclaimer={disclaimerText}
      />
    );
  }

  const visaChip = data.visa_required ? VISA_CHIP[data.visa_required] : undefined;
  const passportLine = data.passport_validity ?? passportDoc?.description ?? null;

  const renderTodo = (doc: EntryRequirementDoc, index: number) => {
    const pendingAck = ackMutation.isPending && ackMutation.variables === doc.name;
    return (
      <div
        key={doc.name}
        data-entry-todo={index === 0 ? "first" : undefined}
        className="rounded-2xl border border-border bg-card p-3.5 shadow-[0_1px_8px_rgba(15,23,42,0.05)]"
      >
        <div className="flex items-start gap-3">
          <RowIcon icon={FileText} tone={doc.mandatory ? "amber" : "slate"} className="mt-0.5" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[14px] font-semibold leading-tight text-foreground">{doc.name}</span>
            </div>
            {/* One quiet meta line instead of a row of coloured chips. */}
            <p className="mt-0.5 flex items-center gap-1 text-[11.5px] font-medium text-muted-foreground">
              <span className={doc.mandatory ? "text-amber-700 dark:text-amber-400" : undefined}>
                {doc.mandatory ? "Required" : "Recommended"}
              </span>
              <span aria-hidden>·</span>
              {doc.verified ? (
                <span className="inline-flex items-center gap-0.5">
                  <BadgeCheck className="h-3 w-3" strokeWidth={1.75} />
                  Official source
                </span>
              ) : (
                <span>Suggested by AI</span>
              )}
            </p>
            {doc.description && (
              <p className="mt-1 text-[12.5px] leading-snug text-muted-foreground">{doc.description}</p>
            )}
            {doc.when && (
              <p className="mt-1.5 flex items-center gap-1 text-[12px] font-medium text-foreground/80">
                <Clock className="h-3 w-3 shrink-0 text-muted-foreground" />
                {doc.when}
              </p>
            )}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {doc.url && (
                <a
                  href={doc.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-[#0D9488] px-3 text-[12px] font-semibold text-white transition-colors hover:bg-[#0a7c72] active:scale-[0.97]"
                >
                  Fill in online
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
              <button
                type="button"
                onClick={() => onUploadForRequirement(doc.name)}
                className={cn(
                  "inline-flex h-8 items-center gap-1 rounded-full px-3 text-[12px] font-semibold transition-colors active:scale-[0.97]",
                  doc.url
                    ? "border border-border bg-background text-foreground hover:bg-muted"
                    : "bg-[#0D9488] text-white hover:bg-[#0a7c72]",
                )}
              >
                <Upload className="h-3 w-3" />
                Upload
              </button>
              <button
                type="button"
                onClick={() => ackMutation.mutate(doc.name)}
                disabled={ackMutation.isPending}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-background px-3 text-[12px] font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97] disabled:opacity-50"
              >
                {pendingAck ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                {doc.url ? "Done" : "I have this"}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderDone = (doc: EntryRequirementDoc) => {
    const ackRow = (acks ?? []).find((a) => a.requirement_name.toLowerCase() === doc.name.toLowerCase());
    const uploaded = uploadedNames?.has(doc.name.toLowerCase());
    return (
      <div
        key={doc.name}
        className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-[12.5px] dark:border-emerald-900 dark:bg-emerald-950/20"
      >
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <div className="min-w-0 flex-1">
          <span className="font-medium text-foreground">{doc.name}</span>
          <span className="text-muted-foreground">
            {uploaded && !ackRow
              ? " · In Bookings"
              : ` · Done${ackRow?.acknowledged_at ? ` ${format(new Date(ackRow.acknowledged_at), "d MMM")}` : ""}`}
          </span>
        </div>
        {ackRow && (
          <button
            type="button"
            onClick={() => unackMutation.mutate(doc.name)}
            disabled={unackMutation.isPending}
            className="shrink-0 text-[11.5px] font-medium text-muted-foreground hover:text-foreground hover:underline"
          >
            Undo
          </button>
        )}
      </div>
    );
  };

  const groupLabel = "px-0.5 pt-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground";

  return (
    <div className="space-y-2">
      {/* Verdict first: visa or not, and how much is left to do. */}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-[0_1px_8px_rgba(15,23,42,0.05)]">
        <p className="text-[15px] font-semibold tracking-tight text-foreground">
          {destName ? `Entering ${destName}` : "Entry requirements"}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {visaChip && <StatusChip tone={visaChip.tone} size="md">{visaChip.label}</StatusChip>}
          {todo.length > 0 ? (
            <StatusChip tone="attention" size="md">
              {todo.length === 1 ? "1 thing to do before you go" : `${todo.length} things to do before you go`}
            </StatusChip>
          ) : required.length > 0 ? (
            <StatusChip tone="positive" size="md">All done</StatusChip>
          ) : null}
        </div>
        {summary && <p className="mt-2 text-[12.5px] leading-snug text-muted-foreground">{summary}</p>}
        {passportLine && (
          <p className="mt-1.5 text-[12.5px] leading-snug text-muted-foreground">
            <span className="font-medium text-foreground">Passport:</span> {passportLine}
          </p>
        )}
        {embassy && (
          <a
            href={embassy}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#0D9488] hover:underline"
          >
            Check the official source
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>

      {isError && (
        <div className="flex items-start gap-2 rounded-xl bg-muted px-3 py-2 text-[12px] text-muted-foreground">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Couldn&apos;t check the visa rules just now.{" "}
            <button type="button" onClick={() => refetch()} className="font-medium underline hover:no-underline">
              Try again
            </button>
          </span>
        </div>
      )}

      {confidence === "low" && !isError && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Limited confidence in this result. Please verify directly with the embassy.</span>
        </div>
      )}
      {confidence === "unknown" && !isError && (
        <div className="flex items-start gap-2 rounded-xl bg-muted px-3 py-2 text-[12px] text-muted-foreground">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>We couldn&apos;t determine entry requirements with certainty. Please check the embassy site directly.</span>
        </div>
      )}

      {todo.length > 0 && (
        <>
          <p className={groupLabel}>To do before you go</p>
          {todo.map(renderTodo)}
        </>
      )}

      {(done.length > 0 || optionalDone.length > 0) && (
        <>
          <p className={groupLabel}>Done</p>
          {[...done, ...optionalDone].map(renderDone)}
        </>
      )}

      {optional.length > 0 && (
        <>
          <p className={groupLabel}>Good to have</p>
          {optional.map((d) => renderTodo(d, -1))}
        </>
      )}

      {hasAiDocs && (
        <p className="flex items-start gap-1.5 px-0.5 pt-1 text-[11px] leading-snug text-muted-foreground">
          <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
          <span>{disclaimerText}</span>
        </p>
      )}

      {isFetching && !isLoading && (
        <p className="pt-1 text-center text-[11px] text-muted-foreground/70">Refreshing entry requirements…</p>
      )}
    </div>
  );
}


/**
 * Required entry documents the signed-in traveller hasn't sorted out yet:
 * not marked done and not uploaded. Leaves out the passport. Drives the
 * Bookings banner, so it uses exactly the same data as the panel.
 */
export function useUnhandledMandatoryCount(
  tripId: string,
  uploadedRequirementNames: Set<string>,
): { count: number; hasData: boolean; first: string | null } {
  const { query } = useMyEntryRequirements(tripId);
  const { data: acks } = useEntryReqAcks(tripId);
  const done = new Set((acks ?? []).map((a) => a.requirement_name.toLowerCase()));
  uploadedRequirementNames.forEach((n) => done.add(n));
  const pending = pendingRequiredDocs(query.data?.documents_needed ?? [], done);
  return { count: pending.length, hasData: !!query.data, first: pending[0]?.name ?? null };
}
