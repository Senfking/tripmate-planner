/**
 * Remove every trace of the signed-in session from this device: Supabase's
 * stored tokens and the cached query data (so the next person to sign in on
 * this phone never sees the previous account's trips).
 */
export function clearLocalAuth(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (/^sb-.+-auth-token/.test(k) || k === "junto-rq-cache-v1")) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Storage unavailable (private mode, WebViews): nothing stored to clear.
  }
}
