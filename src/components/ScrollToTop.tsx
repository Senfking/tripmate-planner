import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { appScroller } from "@/lib/appScroll";

export default function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0 });
    appScroller()?.scrollTo({ top: 0, left: 0 });
  }, [pathname]);
  return null;
}
