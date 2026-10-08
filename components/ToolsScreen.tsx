import type { ToolsView } from "@/lib/view-models";

export function ToolsScreen({ view }: { view: ToolsView }) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Tools</h1>
      <ul className="flex flex-col gap-2" data-testid="tools">
        {view.tools.map((t) => (
          <li key={t.name} className="rounded border p-2">
            {t.webUrl || t.appUrl ? (
              <a href={t.appUrl ?? t.webUrl!} target={t.appUrl ? undefined : "_blank"} rel="noreferrer" className="font-medium" data-testid="tool-link">
                {t.name}
              </a>
            ) : (
              <span className="font-medium">{t.name}</span>
            )}
            <p className="text-sm">{t.description}</p>
            {t.appUrl && t.webUrl && (
              <a href={t.webUrl} target="_blank" rel="noreferrer" className="text-sm">
                Open on the web instead
              </a>
            )}
            {!t.webUrl && !t.appUrl && <p className="text-xs">Link needed from CBS</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
