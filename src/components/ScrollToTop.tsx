import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { appScrollTo } from "@/lib/appScroll";

export default function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    appScrollTo({ top: 0, left: 0 });
  }, [pathname]);
  return null;
}
