import { Plane } from "lucide-react";
import { TabHeroHeader } from "@/components/ui/TabHeroHeader";
import { DesktopFooter } from "@/components/DesktopFooter";

const Trips = () => (
  <div className="min-h-dvh flex flex-col bg-background">
    <TabHeroHeader title="Trips" subtitle="Your group trips will appear here" />
    <div className="flex flex-col items-center justify-center pt-20 text-center px-4">
      <Plane className="h-10 w-10 text-[#0D9488]" strokeWidth={1.5} aria-hidden />
      <h2 className="mt-5 text-lg font-bold text-foreground">No trips yet</h2>
      <p className="mt-2 max-w-[260px] text-[15px] leading-relaxed text-muted-foreground">
        Start planning your next adventure!
      </p>
    </div>
    <DesktopFooter />
  </div>
);

export default Trips;
