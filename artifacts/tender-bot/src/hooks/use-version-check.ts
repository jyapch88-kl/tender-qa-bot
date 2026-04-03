import { useEffect, useRef } from "react";
import { toast } from "@/hooks/use-toast";

const POLL_INTERVAL = 60_000;
const RELOAD_DELAY = 1_500;
const VERSION_URL = "/api/version";

export function useVersionCheck() {
  const versionRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    async function checkVersion() {
      if (document.visibilityState !== "visible") return;

      try {
        const res = await fetch(VERSION_URL, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        const serverVersion = typeof data?.version === "string" ? data.version : null;
        if (!serverVersion) return;

        if (versionRef.current === null) {
          versionRef.current = serverVersion;
          return;
        }

        if (serverVersion !== versionRef.current) {
          versionRef.current = serverVersion;
          toast({ title: "Updating to latest version..." });
          setTimeout(() => window.location.reload(), RELOAD_DELAY);
        }
      } catch {
        // ignore network errors
      }
    }

    checkVersion();
    timerRef.current = setInterval(checkVersion, POLL_INTERVAL);

    function onVisibilityChange() {
      if (document.visibilityState === "visible") {
        checkVersion();
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);
}
