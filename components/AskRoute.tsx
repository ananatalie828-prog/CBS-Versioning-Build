"use client";
import type { ComponentProps } from "react";
import { useMemo } from "react";
import { readSlot, writeSlot } from "@/lib/projects";
import type { ChatMessageVM } from "@/lib/view-models";
import { ChatScreen } from "./ChatScreen";
import { Loading } from "./Loading";
import { NoProject, useOpenProject } from "./ProjectProvider";

const MAX_KEPT = 60;

function parseMessages(raw: unknown): ChatMessageVM[] | null {
  if (!Array.isArray(raw)) return null;
  return raw
    .filter((m): m is ChatMessageVM => !!m && typeof m === "object" && (m.role === "user" || m.role === "assistant") && typeof m.text === "string")
    .map((m) => ({ role: m.role, text: m.text, citedPage: m.citedPage && typeof m.citedPage.slug === "string" ? m.citedPage : null, declined: m.declined === true }));
}

/** Ask for the open project: the conversation picks up where it left off. */
export function AskRoute(props: Omit<ComponentProps<typeof ChatScreen>, "initialMessages" | "onMessages">) {
  const { project, missing } = useOpenProject();
  const id = project?.id ?? null;
  const initial = useMemo(() => (id ? (readSlot(id, "ask", parseMessages) ?? []) : null), [id]);
  if (missing) return <NoProject />;
  if (!id || !initial) return <Loading />;
  return <ChatScreen key={id} {...props} initialMessages={initial} onMessages={(m) => writeSlot(id, "ask", m.slice(-MAX_KEPT))} />;
}
