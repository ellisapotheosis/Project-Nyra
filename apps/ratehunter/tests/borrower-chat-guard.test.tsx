import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { POST } from "@/app/api/openclaw/chat/route";
import { BorrowerChatWidget } from "@/components/BorrowerChatWidget";

const previousFetch = global.fetch;
const vars = ["OPENCLAW_BORROWER_API_URL", "OPENCLAW_BORROWER_API_KEY",
  "BORROWER_CHAT_API_URL", "NEXT_PUBLIC_BORROWER_CHAT_ENDPOINT",
  "NEXT_PUBLIC_BORROWER_CHAT_API_URL"] as const;
const previous = Object.fromEntries(vars.map(name => [name, process.env[name]]));
const fetchMock = jest.fn();
beforeEach(() => {
  global.fetch = fetchMock;
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response("synthetic upstream", {status:200}));
  process.env.OPENCLAW_BORROWER_API_URL = "https://synthetic.invalid";
  process.env.OPENCLAW_BORROWER_API_KEY = "synthetic-key";
  process.env.BORROWER_CHAT_API_URL = "https://synthetic2.invalid";
  process.env.NEXT_PUBLIC_BORROWER_CHAT_ENDPOINT = "https://synthetic3.invalid/chat";
  process.env.NEXT_PUBLIC_BORROWER_CHAT_API_URL = "https://synthetic4.invalid";
});
afterEach(() => {
  global.fetch = previousFetch;
  for (const name of vars) {
    if (previous[name] === undefined) delete process.env[name];
    else process.env[name] = previous[name];
  }
});

test("unverified public chat does not read or relay messages even when legacy endpoints and keys exist", async () => {
  const request = new Request("https://ratehunter.net/api/openclaw/chat", {
    method: "POST", headers: {"Content-Type":"application/json","x-tenant-id":"synthetic-other-tenant"},
    body: JSON.stringify({messages:[{role:"user",content:"synthetic-private-marker"}],stream:true}),
  });
  const response = await POST(request);
  expect(response.status).toBe(503);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.text()).not.toContain("synthetic-private-marker");
  expect(request.bodyUsed).toBe(false);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("a future mount of the inactive widget offers contact without collecting a message", () => {
  const html = renderToStaticMarkup(<BorrowerChatWidget />);
  expect(html).toMatch(/href="tel:\+19494499570"/);
  expect(html).toContain("Call Ellis");
  expect(html).not.toMatch(/<input|<textarea|<form/i);
  expect(fetchMock).not.toHaveBeenCalled();
});
