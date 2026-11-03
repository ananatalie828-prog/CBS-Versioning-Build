import { ExternalLink } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { LINKED_TERMS, type Destination } from "@/lib/destinations";

export function DestinationLink({ dest, children, className = "" }: { dest: Destination; children: ReactNode; className?: string }) {
  const cls = `font-semibold text-blue underline decoration-blue/50 underline-offset-2 transition-colors duration-200 hover:text-blue-ink hover:decoration-blue ${className}`;
  return dest.external ? (
    <a href={dest.href} target="_blank" rel="noreferrer" className={cls}>
      {children}
      <ExternalLink aria-hidden size={12} className="ml-0.5 inline align-baseline" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  ) : (
    <Link href={dest.href} className={cls}>
      {children}
    </Link>
  );
}

/** Guidance text with every tool and platform name turned into a link to where you do it. */
export function LinkedText({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let rest = text;
  let key = 0;
  while (rest) {
    let best: { index: number; length: number; dest: Destination } | null = null;
    for (const [re, dest] of LINKED_TERMS) {
      const m = re.exec(rest);
      if (m && (!best || m.index < best.index || (m.index === best.index && m[0].length > best.length))) best = { index: m.index, length: m[0].length, dest };
    }
    if (!best) {
      out.push(rest);
      break;
    }
    if (best.index > 0) out.push(rest.slice(0, best.index));
    out.push(
      <DestinationLink key={key++} dest={best.dest}>
        {rest.slice(best.index, best.index + best.length)}
      </DestinationLink>,
    );
    rest = rest.slice(best.index + best.length);
  }
  return <>{out}</>;
}
