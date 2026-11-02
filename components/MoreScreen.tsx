import { ChevronRight, UserRound } from "lucide-react";
import Link from "next/link";
import type { ViewerVM } from "@/lib/view-models";
import { MORE_ITEMS } from "./AppNav";
import { Kicker, PageHeader } from "./ui";

export function MoreScreen({ viewer }: { viewer: ViewerVM }) {
  const groups = [
    { kicker: "In the hub", tone: "green" as const, items: MORE_ITEMS.hub },
    { kicker: "Linked out", tone: "blue" as const, items: MORE_ITEMS.linked },
    ...(viewer.isSocial ? [{ kicker: "Social team", tone: "neutral" as const, items: [MORE_ITEMS.social] }] : []),
    { kicker: "You", tone: "neutral" as const, items: [{ href: "/profile", label: viewer.name, icon: UserRound, hint: "Name, beats, sign out" }] },
  ];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="More" />
      {groups.map((g) => (
        <section key={g.kicker} className="flex flex-col gap-2">
          <Kicker tone={g.tone}>{g.kicker}</Kicker>
          <ul className="overflow-hidden rounded-2xl bg-surface">
            {g.items.map((t, i) => {
              const Icon = t.icon;
              return (
                <li key={t.href} className={i > 0 ? "border-t border-line" : ""}>
                  <Link href={t.href} className="flex min-h-14 items-center gap-3 px-4 py-2 transition-colors duration-200 hover:bg-surface-2">
                    <Icon aria-hidden size={20} className={g.tone === "green" ? "text-green" : "text-blue"} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-semibold">{t.label}</span>
                      {t.hint && <span className="text-sm text-ink-2">{t.hint}</span>}
                    </span>
                    <ChevronRight aria-hidden size={18} className="text-ink-3" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
