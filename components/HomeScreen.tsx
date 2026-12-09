import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { LogoMark } from "./Logo";
import { btn } from "./ui";

/** Home: what the Hub is and how to work with it. The projects themselves are on /projects. */
export function HomeScreen() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-8 lg:pt-8" data-testid="home">
      <header className="flex flex-col items-center gap-3 text-center">
        <LogoMark size={64} />
        <div className="flex flex-col items-center gap-1">
          <h1 className="text-[2.5rem] leading-none font-bold">MSJ Hub</h1>
          <p className="text-xs font-bold tracking-[0.14em] text-ink-2 uppercase">CBS News</p>
        </div>
      </header>

      {/* Everything under the two headings is the page's body text: one size, one colour. */}
      <section aria-labelledby="about-h" className="flex flex-col gap-3 rounded-2xl bg-surface p-5 text-base text-ink-2" data-testid="about-hub">
        <h2 id="about-h" className="text-lg text-ink">
          What the Hub is
        </h2>
        <p className="text-pretty">
          The Hub is where you turn a full package, or just ideas, into versions for different social media platforms. It walks you through a guided workflow from story to
          final edit.
        </p>
        <h2 className="pt-2 text-lg text-ink">How to work with it</h2>
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 marker:font-semibold marker:text-blue">
          <li>
            <span className="font-semibold text-ink">Open or start a project</span> and name it after your story, or pick a story from Chartbeat.
          </li>
          <li>
            <span className="font-semibold text-ink">Answer a few short questions,</span> one at a time: what you have (a full package or ideas and an outline),
            which platforms it&apos;s for, and then add your materials. You set the video&apos;s length in Write or the Editor.
          </li>
          <li>
            <span className="font-semibold text-ink">Go to the next step</span> and answer the questions. The Hub will guide you through the rest.
          </li>
          <li>
            <span className="font-semibold text-ink">Check and post it yourself.</span> Everything the AI writes is a draft, so check it against your script.
            Assignments stay in WolfTech.
          </li>
        </ol>
        <p className="text-sm text-ink-3">Already know which tool you need? Every tool is also in the sidebar.</p>
      </section>

      <Link href="/projects" data-testid="go-projects" className={`${btn.base} ${btn.primary} self-center`}>
        Go to your projects
        <ArrowRight aria-hidden size={18} />
      </Link>
    </div>
  );
}
