import React from "react";
import { render, screen } from "@testing-library/react";
import { SiteHeader } from "@/components/site-header";

jest.mock("@/components/theme-switcher", () => ({ ThemeSwitcher: () => <button>Theme</button> }));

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
