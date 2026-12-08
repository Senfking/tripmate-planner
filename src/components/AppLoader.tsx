import { useEffect } from "react";
import { loaderMounted, loaderUnmounted } from "@/lib/bootSplash";

/**
 * Full-screen loading state while the app checks who is signed in or loads a
 * screen's code. While the app is opening, the opening animation (index.html)
 * covers it and stays up for as long as this is mounted. Later, it shows the
 * same animation, but only after a moment: quick loads show nothing at all.
 * It is the Home Screen icon, breathing, with a light sweeping across it.
 * Styles live in index.html (.junto-splash).
 */
export function AppLoader() {
  useEffect(() => {
    loaderMounted();
    return () => loaderUnmounted();
  }, []);

  return (
    <div className="junto-splash" role="status" aria-label="Loading">
      <div className="junto-splash__tile">
        <span className="junto-splash__word">JUNTO</span>
      </div>
      <div className="junto-splash__bar" />
    </div>
  );
}
