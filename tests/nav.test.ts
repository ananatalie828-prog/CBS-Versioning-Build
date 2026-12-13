// The side menu: the open project's name, with the way to another project under it.
import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { createElement } from "react";
import { AppNav } from "@/components/AppNav";

vi.mock("next/navigation", () => ({ usePathname: () => "/write" }));

describe("side menu", () => {
  it("has Switch project under the project's name, going to Projects, on the full sidebar only", () => {
    const html = renderToString(createElement(AppNav));
    const link = html.match(/<a[^>]*data-testid="switch-project"[^>]*>.*?<\/a>/)?.[0] ?? "";
    expect(link).toContain('href="/projects"');
    // With no project open it offers to pick one; the narrow rail has Projects in its list instead.
    expect(link).toContain("Pick a project");
    expect(link).toMatch(/class="[^"]*\bhidden\b[^"]*lg:inline-flex/);
    expect(html.indexOf('data-testid="project-title"')).toBeLessThan(html.indexOf('data-testid="switch-project"'));
    expect(html.indexOf('data-testid="switch-project"')).toBeLessThan(html.indexOf("In the hub"));
    expect(html).toContain('data-testid="tab-projects"');
  });
});
