"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, ExternalLink, Landmark, Settings } from "lucide-react";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { NERVE_URL, PUBLIC_SITE_LINKS, TWENTY_URL } from "@/lib/broker-navigation";

type NavLink = { href: string; label: string; external?: boolean; children?: NavLink[] };
const groups: { title: string; links: NavLink[] }[] = [
  { title: "Mortgage operations", links: [
    { href: "/", label: "Workspace home" },
    { href: "/leads", label: "Leads" },
    { href: "/quotes", label: "Quotes" },
    { href: "/applications", label: "Applications" },
    { href: "/crm", label: "Mortgage CRM", children: [
      { href: "/crm/pipeline", label: "Pipeline" },
      { href: TWENTY_URL, label: "Open Twenty CRM", external: true },
    ] },
    { href: "/campaigns", label: "Campaigns", children: [
      { href: "/campaigns/builder", label: "Campaign builder" },
    ] },
  ] },
  { title: "Intelligence & administration", links: [
    { href: NERVE_URL, label: "Nerve", external: true },
    { href: "/settings", label: "Settings" },
    { href: "/login", label: "Operator login" },
    { href: "https://nexus.projectnyra.com", label: "Nexus control center", external: true },
    { href: process.env.NEXT_PUBLIC_LITELLM_URL ?? "https://litellm.projectnyra.com", label: "LiteLLM gateway", external: true },
  ] },
  { title: "Public sites", links: [...PUBLIC_SITE_LINKS] },
];

const quickLinks = groups[0].links.filter(({ href }) => ["/leads", "/crm", "/quotes", "/campaigns"].includes(href));
const toolLinks = groups.flatMap(({ links }) => links.flatMap(link => [link, ...(link.children ?? [])]));

export function SiteHeader() {
  const pathname = usePathname();
  const menu = useRef<HTMLDetailsElement>(null);
  const menuSummary = useRef<HTMLElement>(null);
  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [pathname]);
  const currentPath = pathname === null ? null : pathname.replace(/\/+$/, "") || "/";
  const closestRoute = (links: NavLink[]) =>
    links
      .filter(({ href, external }) =>
        !external &&
        (currentPath === href || (href !== "/" && currentPath?.startsWith(href + "/")))
      )
      .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const primaryRoute = closestRoute(quickLinks);
  const toolsRoute = closestRoute(toolLinks);
  const current = (href: string, route: string | undefined) =>
    route === href ? (currentPath === href ? "page" : "location") : undefined;
  function renderToolLink({ href, label, external }: NavLink) {
    return (
      <Link href={href} target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined}
        aria-current={!external ? current(href, toolsRoute) : undefined}
        onClick={() => { if (menu.current) menu.current.open = false; }}
        className={cn("flex min-h-10 items-center justify-between gap-2 rounded-lg px-2 py-2 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", !external && current(href, toolsRoute) && "bg-muted font-semibold")}>
        <span>{label}</span>{external && <ExternalLink aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />}
      </Link>
    );
  }
  return (
    <header className="sticky top-0 z-50 border-b border-border/60 bg-background/95 backdrop-blur">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-2 focus:z-[60] focus:rounded-md focus:bg-background focus:px-4 focus:py-3 focus:text-foreground focus:ring-2 focus:ring-primary">Skip to main content</a>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:gap-4 sm:px-5 lg:px-8">
        <Link href="/" className="flex min-w-0 items-center gap-2 sm:shrink-0 sm:gap-3" aria-label="Project Nyra workspace home">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-card text-primary shadow-sm sm:size-10"><Landmark aria-hidden="true" className="size-5" /></span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold tracking-tight sm:text-lg">Project Nyra</span>
            <span className="hidden text-xs text-muted-foreground lg:block">Broker workspace</span>
          </span>
        </Link>
        <nav aria-label="Primary workspace navigation" className="hidden items-center gap-1 lg:flex">
          {quickLinks.map(({ href, label }) => (
            <Link key={href} href={href} aria-current={current(href, primaryRoute)} className={cn(buttonVariants({ variant: current(href, primaryRoute) ? "secondary" : "ghost", size: "sm" }), "rounded-lg")}>{label}</Link>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <details ref={menu} className="group" onKeyDown={(event) => {
            if (event.key === "Escape" && menu.current?.open) {
              menu.current.open = false;
              menuSummary.current?.focus();
            }
          }}>
            <summary ref={menuSummary} className="flex min-h-9 cursor-pointer list-none items-center gap-1 rounded-lg border border-border/60 bg-card px-2 text-xs font-semibold marker:content-none hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3 sm:text-sm [&::-webkit-details-marker]:hidden">
              All tools <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            <nav aria-label="All workspace tools" className="absolute inset-x-3 top-full mt-2 max-h-[min(72vh,34rem)] overflow-y-auto rounded-2xl border border-border bg-background p-4 shadow-2xl sm:left-auto sm:right-5 sm:w-[min(42rem,calc(100vw-2.5rem))] lg:right-8">
              <div className="grid gap-5 sm:grid-cols-2">
                {groups.map(({ title, links }) => (
                  <section key={title} aria-label={title} className="space-y-2">
                    <h2 className="px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>
                    <ul className="space-y-0.5">
                      {links.map(link => (
                        <li key={link.href}>
                          {renderToolLink(link)}
                          {link.children?.length ? (
                            <ul className="ml-3 space-y-0.5 border-l border-border/70 pl-2" aria-label={link.label + " subpages"}>
                              {link.children.map(child => <li key={child.href}>{renderToolLink(child)}</li>)}
                            </ul>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </nav>
          </details>
          <ThemeSwitcher />
          <Link href="/settings" className="hidden size-9 items-center justify-center rounded-full border border-border/60 bg-card text-muted-foreground hover:text-foreground sm:inline-flex" aria-label="Open settings"><Settings aria-hidden="true" className="size-4" /></Link>
        </div>
      </div>
    </header>
  );
}
