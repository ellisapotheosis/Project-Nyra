import React from "react";
import { render, screen, within } from "@testing-library/react";
import { SiteHeader } from "@/components/site-header";

let mockPathname: string | null = "/";
jest.mock("next/navigation", () => ({usePathname: () => mockPathname}));
jest.mock("@/components/theme-switcher", () => ({ThemeSwitcher: () => <button>Theme</button>}));

function navLinks(path: string | null) {
  mockPathname = path;
  const {container} = render(<SiteHeader />);
  const details = container.querySelector("details")!;
  details.open = true;
  return {
    primary: within(screen.getByRole("navigation", {name: "Primary workspace navigation"})),
    tools: within(screen.getByRole("navigation", {name: "All workspace tools"})),
  };
}

test("lead detail retains its parent location without marking home current", () => {
  const {primary, tools} = navLinks("/leads/test-id");
  expect(primary.getByRole("link", {name:"Leads"})).toHaveAttribute("aria-current", "location");
  expect(tools.getByRole("link", {name:"Leads"})).toHaveAttribute("aria-current", "location");
  expect(tools.getByRole("link", {name:"Workspace home"})).not.toHaveAttribute("aria-current");
});

test("campaign builder detail marks most-specific tools entry and primary campaigns location", () => {
  const {primary, tools} = navLinks("/campaigns/builder/test-id");
  expect(primary.getByRole("link", {name:"Campaigns"})).toHaveAttribute("aria-current", "location");
  expect(tools.getByRole("link", {name:"Campaign builder"})).toHaveAttribute("aria-current", "location");
  expect(tools.getByRole("link", {name:"Campaigns"})).not.toHaveAttribute("aria-current");
});

test("exact navigation uses page semantics and segment collisions are excluded", () => {
  const {primary, tools} = navLinks("/leads-extra");
  expect(primary.getByRole("link", {name:"Leads"})).not.toHaveAttribute("aria-current");
  expect(tools.getByRole("link", {name:"Leads"})).not.toHaveAttribute("aria-current");
});
test("exact link is identified as the current page", () => {
  const {primary, tools} = navLinks("/leads");
  expect(primary.getByRole("link", {name:"Leads"})).toHaveAttribute("aria-current", "page");
  expect(tools.getByRole("link", {name:"Leads"})).toHaveAttribute("aria-current", "page");
});
test("trailing slash normalizes to the exact route", () => {
  const {primary} = navLinks("/leads/");
  expect(primary.getByRole("link", {name:"Leads"})).toHaveAttribute("aria-current", "page");
});
test("unavailable pathname does not mark workspace home current", () => {
  const {tools} = navLinks(null);
  expect(tools.getByRole("link", {name:"Workspace home"})).not.toHaveAttribute("aria-current");
});

test("a single compact menu exposes grouped navigation and distinct Nexus and LiteLLM links", () => {
  render(<SiteHeader />);
  const menu = screen.getByText("All tools");
  expect(menu.tagName).toBe("SUMMARY");
  expect(menu.parentElement?.tagName).toBe("DETAILS");
  expect(menu.parentElement).not.toHaveAttribute("open");
  expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute("href", "#main-content");
  expect(screen.getByText("Nexus control center").closest("a")).toHaveAttribute("href", "https://nexus.projectnyra.com");
  expect(screen.getByText("LiteLLM gateway").closest("a")).toHaveAttribute("href", "https://litellm.projectnyra.com");
});

test("CRM and Campaigns own their subpages; public links and Nerve are consolidated", () => {
  const {primary, tools} = navLinks("/crm/pipeline");
  expect(primary.getByRole("link", {name:"Mortgage CRM"})).toHaveAttribute("aria-current", "location");
  expect(primary.queryByRole("link", {name:"Pipeline"})).not.toBeInTheDocument();
  const crmGroup=within(tools.getByRole("list", {name:"Mortgage CRM subpages"}));
  expect(crmGroup.getByRole("link", {name:"Pipeline"})).toHaveAttribute("aria-current","page");
  expect(crmGroup.getByRole("link", {name:"Open Twenty CRM"})).toHaveAttribute("href","https://twenty.projectnyra.com");
  expect(within(tools.getByRole("list",{name:"Campaigns subpages"})).getByRole("link",{name:"Campaign builder"})).toHaveAttribute("href","/campaigns/builder");
  expect(tools.getAllByRole("link", {name:"Nerve"})).toHaveLength(1);
  expect(tools.getByRole("link", {name:"Nerve"})).toHaveAttribute("href","https://nerve.projectnyra.com");
  expect(tools.queryByRole("link", {name:"Assistant"})).not.toBeInTheDocument();
  expect(tools.queryByRole("link", {name:"OpenClaw readiness"})).not.toBeInTheDocument();
  expect(tools.queryByRole("link", {name:"Admin"})).not.toBeInTheDocument();
  const publicLinks=within(tools.getByRole("region",{name:"Public sites"})).getAllByRole("link");
  expect(publicLinks.map(link=>link.getAttribute("href"))).toEqual(["https://ratehunter.net","https://projectnyra.com/cinematic/"]);
});
