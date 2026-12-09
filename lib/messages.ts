import type { ActionError, ActionResult, PickupStatus, Platform } from "./types";

/** User-facing text for action errors. */
export function errorMessage(result: Extract<ActionResult, { ok: false }>): string {
  const byCode: Record<ActionError, string> = {
    not_authenticated: "Your session ended. Sign in again.",
    forbidden: "You don't have permission to do that.",
    not_found: "That story isn't available anymore.",
    already_claimed: `Already claimed${result.ownerName ? ` by ${result.ownerName}` : ""}.`,
    already_yours: "You already have this one.",
    posted_locked: "This story is posted, so it can't be changed or released.",
    invalid_links: "Links must be full https:// addresses.",
    invalid_entries: "Check the story: it needs a title, and links must be full https:// addresses.",
    invalid_input: "Some of those values aren't valid.",
    unknown_user: "That person isn't on the roster.",
    msj_full: "That MSJ already has 2 stories today. Unassign one first.",
    rate_limited: "You've hit today's AI limit. It resets at midnight.",
    not_configured: "AI features aren't set up yet. Add the Parley API key.",
    too_long: "That one was too much for the AI at once. Try fewer platforms at a time, or a shorter script: the key part and the best quote.",
    server_error: "The AI's reply didn't come through this time. Nothing you entered is lost: press the button again.",
  };
  return byCode[result.error];
}

export const STATUS_LABEL: Record<PickupStatus | "open", string> = {
  open: "Open",
  picked_up: "Picked up",
  editing: "Editing",
  posted: "Posted",
};

export const PLATFORM_LABEL: Record<Platform, string> = {
  facebook: "Facebook",
  youtube: "YouTube",
  youtube_shorts: "YouTube Shorts",
  instagram: "Instagram",
  tiktok: "TikTok",
  x: "X",
};
