"use client";
import { useEffect, useState } from "react";
import { loadStationLogo, LOGO_EVENT } from "@/lib/edit/browser/session-store";

/**
 * The station's logo PNG and a URL to show it, kept up to date when the
 * Station style page saves a new one. undefined while loading, null if there
 * is none.
 */
export function useStationLogo(): { blob: Blob; url: string } | null | undefined {
  const [logo, setLogo] = useState<{ blob: Blob; url: string } | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    let url = "";
    const load = () =>
      void loadStationLogo().then((blob) => {
        if (!live) return;
        if (url) URL.revokeObjectURL(url);
        url = blob ? URL.createObjectURL(blob) : "";
        setLogo(blob ? { blob, url } : null);
      });
    load();
    window.addEventListener(LOGO_EVENT, load);
    return () => {
      live = false;
      window.removeEventListener(LOGO_EVENT, load);
      if (url) URL.revokeObjectURL(url);
    };
  }, []);
  return logo;
}
