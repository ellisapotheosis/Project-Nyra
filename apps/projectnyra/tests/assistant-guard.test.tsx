import React from "react";
import { render, screen } from "@testing-library/react";
import AssistantPage from "@/app/(assistant)/assistant/page";
import OpenClawToolsPage from "@/app/(assistant)/tools/openclaw/page";

jest.mock("next/server", () => ({
  NextResponse: {
    json: (body: unknown, init: { status?: number; headers?: Record<string, string> } = {}) => ({
      status: init.status ?? 200, headers: init.headers ?? {}, json: async () => body,
    }),
  },
}));

import { POST } from "@/app/api/internal/openclaw/chat/route";
import { GET } from "@/app/api/internal/openclaw/health/route";

test("unqualified assistant routes fail closed without reading messages or connecting upstream", async () => {
  const oldFetch = global.fetch;
  const mock = jest.fn().mockRejectedValue(new Error("unexpected network access"));
  global.fetch = mock as typeof fetch;
  try {
    const incoming = { json: jest.fn().mockResolvedValue({messages: [{role:"user",content:"synthetic only"}]}), headers: { get: () => null } };
    const result = await POST(incoming as never);
    expect(result.status).toBe(503);
    expect((result.headers as unknown as Record<string, string>)["Cache-Control"]).toBe("no-store");
    expect(incoming.json).not.toHaveBeenCalled();
    const health = await GET();
    expect(health.status).toBe(503);
    expect((health.headers as unknown as Record<string, string>)["Cache-Control"]).toBe("no-store");
    expect(mock).not.toHaveBeenCalled();
  } finally {
    global.fetch = oldFetch;
  }
});

test("tools panel truthfully labels unavailable inference and never offers a chat input", () => {
  render(<OpenClawToolsPage />);
  expect(screen.getByText(/private inference not verified/i)).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
});

test("broker assistant is a useful read-only navigation surface without a message composer", () => {
  render(<AssistantPage />);
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.getByText(/private inference not verified/i)).toBeInTheDocument();
  expect(screen.getByRole("link", {name: /lead workspace/i})).toHaveAttribute("href", "/leads");
  expect(screen.getByRole("link", {name: /quote workspace/i})).toHaveAttribute("href", "/quotes");
  expect(screen.getByRole("link", {name: /campaign workspace/i})).toHaveAttribute("href", "/campaigns");
});
