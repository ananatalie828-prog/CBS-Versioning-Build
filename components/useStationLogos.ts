"use client";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { deleteLogoImage, loadLogoImage, saveLogoImage } from "@/lib/edit/browser/session-store";
import type { LogoImage } from "@/lib/edit/browser/logo-image";
import { loadLogos, LOGO_EVENT, LOGO_MAX, LOGOS_KEY, newLogo, parseLogos, rawLogos, saveLogos, type Logo, type StationLogos } from "@/lib/station-logo";

/** A logo's PNG and a URL to show it. */
export type LogoPicture = { blob: Blob; url: string };
/** A logo with its picture: null when the picture isn't in this browser any more. */
export type PlacedLogo = { logo: Logo; image: LogoPicture | null };
export type StationLogoSet = { folder: string; logos: PlacedLogo[] };

/*
 * The pictures, read once each and shared by every page that shows them. A
 * logo just added is put here before its settings are saved, so it never shows
 * as missing while it's read back. Replaced, not changed, so React sees when
 * it changes.
 */
let pictures: ReadonlyMap<string, LogoPicture | null> = new Map();
const NONE: ReadonlyMap<string, LogoPicture | null> = new Map();
const reading = new Set<string>();
const listeners = new Set<() => void>();

function setPicture(id: string, blob: Blob | null | "forget") {
  const next = new Map(pictures);
  const old = next.get(id);
  if (old) URL.revokeObjectURL(old.url);
  if (blob === "forget") next.delete(id);
  else next.set(id, blob ? { blob, url: URL.createObjectURL(blob) } : null);
  pictures = next;
  listeners.forEach((f) => f());
}

function read(id: string) {
  if (pictures.has(id) || reading.has(id)) return;
  reading.add(id);
  void loadLogoImage(id).then((blob) => {
    reading.delete(id);
    setPicture(id, blob);
  });
}

function subscribeSettings(onChange: () => void) {
  const onStorage = (e: StorageEvent) => e.key === LOGOS_KEY && onChange();
  window.addEventListener("storage", onStorage);
  window.addEventListener(LOGO_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(LOGO_EVENT, onChange);
  };
}

function subscribePictures(onChange: () => void) {
  listeners.add(onChange);
  return () => void listeners.delete(onChange);
}

/**
 * The station's logos with their pictures. undefined until this browser has
 * been read (the server can't see it) and every logo's picture looked for.
 */
export function useStationLogos(): StationLogoSet | undefined {
  const raw = useSyncExternalStore<string | null | undefined>(subscribeSettings, rawLogos, () => undefined);
  const pics = useSyncExternalStore(subscribePictures, () => pictures, () => NONE);
  const settings = useMemo(() => (raw === undefined ? undefined : parseLogos(raw)), [raw]);
  useEffect(() => settings?.logos.forEach((l) => read(l.id)), [settings]);
  return useMemo(() => {
    if (!settings || settings.logos.some((l) => !pics.has(l.id))) return undefined;
    return { folder: settings.folder, logos: settings.logos.map((logo) => ({ logo, image: pics.get(logo.id) ?? null })) };
  }, [settings, pics]);
}

/** The settings alone, as saved: what TASTE.md and the XML need. */
export const settingsOf = (set: StationLogoSet): StationLogos => ({ version: 1, folder: set.folder, logos: set.logos.map((p) => p.logo) });

export class LogoSaveError extends Error {}

/** What the Station style page does with the logos. Each saves straight away. */
export interface LogoActions {
  add: (img: LogoImage) => Promise<Logo>;
  /** Changes the saved logos: a logo moved, sized or faded, or the folder. Works on what's saved, so quick changes in a row never undo each other. */
  change: (update: (s: StationLogos) => StationLogos) => void;
  remove: (id: string) => Promise<void>;
}

export const logoActions: LogoActions = {
  /** Keeps the picture, then adds the logo at the first free spot. */
  async add(img) {
    const s = loadLogos();
    if (s.logos.length >= LOGO_MAX) throw new LogoSaveError(`There's room for ${LOGO_MAX} logos. Remove one to add another.`);
    const logo = newLogo(img, s.logos);
    try {
      await saveLogoImage(logo.id, img.blob);
    } catch (err) {
      console.error(err);
      throw new LogoSaveError("This browser wouldn't keep the logo. Try again, or try a smaller file.");
    }
    setPicture(logo.id, img.blob);
    if (!saveLogos({ ...s, logos: [...s.logos, logo] })) {
      setPicture(logo.id, "forget");
      void deleteLogoImage(logo.id).catch(() => {});
      throw new LogoSaveError("This browser wouldn't keep the logo. Try again, or try a smaller file.");
    }
    return logo;
  },
  change(update) {
    if (!saveLogos(update(loadLogos()))) throw new LogoSaveError("This browser wouldn't keep the change.");
  },
  /** Takes the logo off every reel and out of this browser. */
  async remove(id) {
    const s = loadLogos();
    if (!saveLogos({ ...s, logos: s.logos.filter((l) => l.id !== id) })) throw new LogoSaveError("This browser wouldn't remove the logo. Try again.");
    setPicture(id, "forget");
    await deleteLogoImage(id).catch((err) => console.warn("Couldn't delete a station logo's picture", err));
  },
};
