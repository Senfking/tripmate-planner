import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { stashPendingPrompt } from "@/components/hero/usePendingPrompt";
import { FeatureAIBuilder } from "@/components/landing/FeatureAIBuilder";
import { FeatureTripDashboard } from "@/components/landing/FeatureTripDashboard";
import { ExpenseHero, ExpenseHowItWorks, ExpenseFeatures, ExpenseFinalCTA } from "@/components/landing/ExpenseLanding";
import { FeaturePhoneSection } from "@/components/landing/FeaturePhoneSection";
import { FAQ } from "@/components/landing/FAQ";
import mockupExpenses from "@/assets/mockup-expenses.webp";
import mockupBookings from "@/assets/mockup-bookings.webp";
import mockupTrips from "@/assets/mockup-trips-page.webp";
import { TripCarousels } from "@/components/landing/TripCarousel";
const AnonTripGenerator = lazy(() =>
  import("@/components/trip-builder/AnonTripGenerator").then((m) => ({ default: m.AnonTripGenerator })),
);
import { ContextualSignupModal } from "@/components/auth/ContextualSignupModal";
import { HomeSEO } from "@/components/seo/HomeSEO";
import { isAnonRateLimited, markAnonRateLimited } from "@/lib/anonSession";

// Scroll-reveal hook (ported from /landing-old). Keeps the dark-section
// + carousels feeling premium on first scroll without bringing in extra
// animation libraries.
function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          el.classList.add("landing-visible");
          io.unobserve(el);
        }
      },
      { threshold: 0.1 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

function Reveal({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const ref = useReveal();
  return (
    <div ref={ref} className={`landing-reveal ${className}`}>
      {children}
    </div>
  );
}

// Public landing at /. Hero (atmospheric photo) on top, then the dark
// "Get to know Junto" feature/phone-mockup section (FeatureCards), then
// the destination card carousels (TripCarousels), then footer. Sections
// are ported as-is from /landing-old per the brief.
export default function PublicLanding() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [anonPrompt, setAnonPrompt] = useState<string | null>(null);
  const [rateLimitOpen, setRateLimitOpen] = useState(false);

  function startTrip() {
    navigate(user ? "/app/trips" : "/ref");
  }

  function handleSubmit(prompt: string) {
    if (user) {
      stashPendingPrompt(prompt);
      navigate("/trips/new");
      return;
    }
    // If this visitor has already burned their free preview today, skip
    // the streaming UI entirely — just pop the signup modal over the
    // (blurred) homepage so they never see a black "generating" screen.
    if (isAnonRateLimited()) {
      setRateLimitOpen(true);
      return;
    }
    setAnonPrompt(prompt);
  }

  if (anonPrompt) {
    return (
      <Suspense fallback={null}>
        <AnonTripGenerator
          prompt={anonPrompt}
          onCancel={() => setAnonPrompt(null)}
          onRateLimited={() => {
            markAnonRateLimited();
            setAnonPrompt(null);
            setRateLimitOpen(true);
          }}
        />
      </Suspense>
    );
  }

  return (
    <div className="bg-[#fafaf9] text-[#1a1a1a] min-h-dvh overflow-x-hidden">
      <HomeSEO />
      {/* Expense-first: splitting trip costs is the hero feature; trip
          planning is presented further down as a secondary capability. */}
      <ExpenseHero onStart={startTrip} />
      <ExpenseHowItWorks />
      <ExpenseFeatures />

      <FeaturePhoneSection
        eyebrow="Expenses"
        headline="Every balance, always exact."
        body="Multiple currencies, custom shares and live balances for the whole group. Each expense keeps the exchange rate of its own day, so nothing shifts after you've settled."
        image={mockupExpenses}
        alt="Junto expenses screen on iPhone showing balances and a list of split expenses"
        imageSide="right"
      />
      <FeaturePhoneSection
        eyebrow="Bookings"
        headline="Your flights and stays, on one timeline."
        body="Drop in a confirmation email or PDF and Junto pulls out times, references and check-in dates, and lays the trip out day by day for everyone."
        image={mockupBookings}
        alt="Junto bookings screen on iPhone showing flight tickets and a hotel confirmation"
        imageSide="left"
      />

      {/* Planning: still there, no longer the headline */}
      <FeatureAIBuilder />
      <FeatureTripDashboard />
      <FeaturePhoneSection
        eyebrow="All your trips"
        headline="Every trip, and every balance, in one place."
        body="Current trips, upcoming ones and past ones, with expenses and balances tracked across all of them."
        image={mockupTrips}
        alt="Junto trips home screen on iPhone showing a live trip card and an upcoming trip"
        imageSide="right"
      />

      {/* Destination card carousels — curated slice. id used by Hero's
          "Browse trip ideas" chip to smooth-scroll here. */}
      <section id="trip-ideas" className="py-20 sm:py-28 scroll-mt-4 bg-[#FAFAF9]">
        <Reveal>
          <TripCarousels limit={4} showSeeAllFooter />
        </Reveal>
      </section>

      {/* FAQ — visible on-page; mirrors FAQPage JSON-LD in index.html */}
      <Reveal>
        <FAQ />
      </Reveal>

      <ExpenseFinalCTA onStart={startTrip} />
      {/* Footer (ported) */}
      <footer className="py-10 px-5 border-t border-[#e5e5e5]">
        <div className="mx-auto max-w-5xl grid grid-cols-3 items-center gap-4 text-sm text-[#52525b]">
          <span className="text-xs justify-self-start">&copy; {new Date().getFullYear()} Junto</span>
          <span className="font-extrabold tracking-[0.32em] uppercase text-[#1a1a1a] text-base justify-self-center">
            Junto
          </span>
          <div className="flex items-center gap-6 justify-self-end">
            <Link to="/guides" className="hover:text-[#1a1a1a] transition-colors">Field Guide</Link>
            <Link to="/privacy" className="hover:text-[#1a1a1a] transition-colors">Privacy</Link>
            <Link to="/terms" className="hover:text-[#1a1a1a] transition-colors">Terms</Link>
          </div>
        </div>
      </footer>

      {/* Rate-limit signup modal — overlay (Dialog/Drawer) provides a
          backdrop blur so the homepage stays visible behind the modal. */}
      <ContextualSignupModal
        open={rateLimitOpen}
        onOpenChange={setRateLimitOpen}
        trigger="rate_limit"
        fallbackRedirect="/trips/new"
      />
    </div>
  );
}
