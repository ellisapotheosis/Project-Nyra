import { request, ApiError } from "@/lib/api/base";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { useApi } from "@/lib/api/hooks";
import { crmApi } from "@/lib/api/crm";
import { brokerOwnerAuthorization } from "@/lib/broker-browser-session";
jest.mock("@/lib/broker-browser-session",()=>({brokerOwnerAuthorization:jest.fn()}));
const authorize=brokerOwnerAuthorization as jest.Mock;
// Lead-profile route tests use the real page, actual useApi/base/CRM adapter
// and actual StatusGate state rendering. Decorative primitives and timeline
// rendering are inert, so the fixture observes only synthetic identities.
const mockLeadRoute = { id: "fixture-A" };
const mockGateFrames: Array<{ route: string; leadId: string | null }> = [];
const mockTimelineFrames: Array<{ route: string; logIds: string[] }> = [];
const mockVisual = ({ children }: { children?: ReactNode }) => children ?? null;
jest.mock("next/navigation", () => ({ useParams: () => mockLeadRoute }));
jest.mock("@/components/ui/card", () => ({
  Card: mockVisual, CardContent: mockVisual, CardHeader: mockVisual, CardTitle: mockVisual,
}));
jest.mock("@/components/ui/button", () => ({ Button: mockVisual }));
jest.mock("@/components/ui/badge", () => ({ Badge: mockVisual }));
jest.mock("@/components/ui/tabs", () => ({
  Tabs: mockVisual, TabsContent: mockVisual, TabsList: mockVisual, TabsTrigger: mockVisual,
}));
jest.mock("@/components/ui/scroll-area", () => ({ ScrollArea: mockVisual }));
jest.mock("@/components/status-gate", () => {
  const actual = jest.requireActual<typeof import("@/components/status-gate")>("@/components/status-gate");
  const react = jest.requireActual<typeof import("react")>("react");
  return {
    StatusGate: (props: React.ComponentProps<typeof actual.StatusGate>) => {
      const lead = props.data as { id?: string } | null;
      mockGateFrames.push({ route: mockLeadRoute.id, leadId: lead?.id ?? null });
      return react.createElement(actual.StatusGate, props);
    },
  };
});
jest.mock("@/components/leads/timeline", () => ({
  Timeline: ({ logs }: { logs: Array<{ id: string }> }) => {
    mockTimelineFrames.push({ route: mockLeadRoute.id, logIds: logs.map(log => log.id) });
    return null;
  },
}));

const originalFetch=global.fetch;
let fetcher:jest.Mock;
beforeEach(()=>{
  jest.clearAllMocks();
  authorize.mockImplementation(async (url,method)=>url==="/api/leads"&&method==="GET"?"Bearer synthetic-token":null);
  fetcher=jest.fn().mockResolvedValue({ok:true,status:200,json:async()=>({leads:[]})});
  global.fetch=fetcher as typeof fetch;
});
afterEach(()=>{global.fetch=originalFetch;});
test("same-origin qualifying read carries only the in-memory bearer, no redirect or cache",async()=>{
  await request("/api/leads",{baseUrl:"",apiKey:"secret-fixture-must-not-reach-browser"},{method:"GET"});
  const [url,init]=fetcher.mock.calls[0];
  expect(url).toBe("/api/leads");
  expect(new Headers(init.headers).get("Authorization")).toBe("Bearer synthetic-token");
  expect(new Headers(init.headers).get("x-api-key")).toBeNull();
  expect(init.redirect).toBe("error");
  expect(init.cache).toBe("no-store");
});
test("other browser routes never receive that bearer automatically",async()=>{
  await request("/api/campaigns",{baseUrl:""},{method:"GET"});
  const [,init]=fetcher.mock.calls[0];
  expect(new Headers(init.headers).get("Authorization")).toBeNull();
});

test("shared UI adapters never use private provider URLs or service keys",async()=>{
  const {crmApi}=await import("@/lib/api/crm");
  const {campaignApi}=await import("@/lib/api/campaigns");
  const {quoteApi}=await import("@/lib/api/quotes");
  await crmApi.getLeads();
  await campaignApi.getCampaigns();
  await quoteApi.getLoanTypes();
  expect(fetcher.mock.calls.map(call=>call[0])).toEqual(["/api/leads","/api/campaigns","/api/quote/loan-types"]);
  for(const [,init] of fetcher.mock.calls) expect(new Headers(init.headers).get("x-api-key")).toBeNull();
});

describe("broker API read state freshness", () => {
  const lead = { id: "synthetic-A", name: "Synthetic fixture only" };
  const newer = { id: "synthetic-B" };
  function response(status: number, payload: unknown) {
    return { ok: status >= 200 && status < 300, status, statusText: String(status),
      json: async () => payload, text: async () => "" };
  }
  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
  }
  test.each([401, 403, 503])("prior private data is cleared during and after HTTP %i", async status => {
    const { result } = renderHook(() => useApi(crmApi.getLeads));
    fetcher.mockResolvedValueOnce(response(200, { leads: [lead] }));
    await act(async () => { await result.current.execute(); });
    expect(result.current.data).toEqual({ leads: [lead] });
    const pending = deferred<ReturnType<typeof response>>();
    fetcher.mockReturnValueOnce(pending.promise);
    let call!: Promise<unknown>;
    act(() => { call = result.current.execute().catch(err => err); });
    expect(result.current.data).toBeNull();
    expect(result.current.isLoading).toBe(true);
    await act(async () => { pending.resolve(response(status, {})); await call; });
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeInstanceOf(ApiError);
    expect((result.current.error as ApiError).status).toBe(status);
    expect(result.current.isLoading).toBe(false);
  });
  test("worker/network rejection does not retain previous data", async () => {
    const { result } = renderHook(() => useApi(crmApi.getLeads));
    fetcher.mockResolvedValueOnce(response(200, { leads: [lead] }));
    await act(async () => { await result.current.execute(); });
    fetcher.mockRejectedValueOnce(new Error("synthetic offline"));
    await act(async () => { await result.current.execute().catch(() => {}); });
    expect(result.current.data).toBeNull();
    expect(result.current.error?.message).toBe("synthetic offline");
    expect(result.current.isLoading).toBe(false);
  });
  test("old successful response cannot repopulate data after newer 403", async () => {
    const { result } = renderHook(() => useApi(crmApi.getLeads));
    const pending = deferred<ReturnType<typeof response>>();
    fetcher.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(response(403, {}));
    let old!: Promise<unknown>;
    await act(async () => { old = result.current.execute(); await Promise.resolve(); });
    await act(async () => { await result.current.execute().catch(() => {}); });
    let historical: unknown;
    await act(async () => { pending.resolve(response(200, { leads: [lead] })); historical = await old; });
    expect(historical).toEqual({ leads: [lead] });
    expect(result.current.data).toBeNull();
    expect((result.current.error as ApiError).status).toBe(403);
    expect(result.current.isLoading).toBe(false);
  });
  test("old failure cannot overwrite newer successful authorized response", async () => {
    const { result } = renderHook(() => useApi(crmApi.getLeads));
    const pending = deferred<ReturnType<typeof response>>();
    fetcher.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(response(200, { leads: [newer] }));
    let old!: Promise<unknown>;
    await act(async () => { old = result.current.execute().catch(err => err); await Promise.resolve(); });
    await act(async () => { await result.current.execute(); });
    let historicalError: unknown;
    await act(async () => { pending.resolve(response(401, {})); historicalError = await old; });
    expect(historicalError).toBeInstanceOf(ApiError);
    expect((historicalError as ApiError).status).toBe(401);
    expect(result.current.data).toEqual({ leads: [newer] });
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });
  test("old completion cannot clear loading for newer in-flight request", async () => {
    const { result } = renderHook(() => useApi(crmApi.getLeads));
    const first = deferred<ReturnType<typeof response>>();
    const second = deferred<ReturnType<typeof response>>();
    fetcher.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    let old!: Promise<unknown>, latest!: Promise<unknown>;
    await act(async () => { old = result.current.execute(); await Promise.resolve(); });
    await act(async () => { latest = result.current.execute(); await Promise.resolve(); });
    await act(async () => { first.resolve(response(200, { leads: [lead] })); await old; });
    expect(result.current.data).toBeNull();
    expect(result.current.isLoading).toBe(true);
    await act(async () => { second.resolve(response(200, { leads: [newer] })); await latest; });
    expect(result.current.data).toEqual({ leads: [newer] });
    expect(result.current.isLoading).toBe(false);
  });
  test("successful retry clears the prior error, and a valid empty response stays empty", async () => {
    const { result } = renderHook(() => useApi(crmApi.getLeads));
    fetcher.mockResolvedValueOnce(response(403, {})).mockResolvedValueOnce(response(200, { leads: [] }));
    await act(async () => { await result.current.execute().catch(() => {}); });
    await act(async () => { await result.current.execute(); });
    expect(result.current.data).toEqual({ leads: [] });
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  test.each([200, 403])("settling the original hook after unmount attempts no state writes (HTTP %i)", async status => {
    // React silently ignores setState on an unmounted component. Spy on the
    // actual setters captured by this hook, not the rendered state of a second
    // instance, so an attempted post-unmount write is observable.
    const react = jest.requireActual<typeof import("react")>("react");
    const originalUseState = react.useState;
    const wrappers = new WeakMap<object, (next: unknown) => void>();
    const writes: boolean[] = [];
    let capture = false;
    let detached = false;
    const stateSpy = jest.spyOn(react, "useState").mockImplementation(((initial?: unknown) => {
      const [value, setValue] = originalUseState(initial);
      if (!capture) return [value, setValue];
      let wrapped = wrappers.get(setValue);
      if (!wrapped) {
        wrapped = (next: unknown) => {
          writes.push(detached);
          setValue(next);
        };
        wrappers.set(setValue, wrapped);
      }
      return [value, wrapped];
    }) as typeof react.useState);
    try {
      const mounted = renderHook(() => {
        capture = true;
        try { return useApi(crmApi.getLeads); }
        finally { capture = false; }
      });
      const pending = deferred<ReturnType<typeof response>>();
      fetcher.mockReturnValueOnce(pending.promise);
      let call!: Promise<unknown>;
      await act(async () => { call = mounted.result.current.execute().catch(err => err); await Promise.resolve(); });
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(mounted.result.current.isLoading).toBe(true);
      // Positive control: the original hook's loading/data/error setters were
      // actually instrumented when the request began.
      expect(writes.filter(value => !value)).toHaveLength(3);
      mounted.unmount();
      detached = true;
      let historical: unknown;
      await act(async () => {
        pending.resolve(response(status, status === 200 ? { leads: [lead] } : {}));
        historical = await call;
      });
      if (status === 200) expect(historical).toEqual({ leads: [lead] });
      else {
        expect(historical).toBeInstanceOf(ApiError);
        expect((historical as ApiError).status).toBe(status);
      }
      expect(writes.filter(value => value)).toHaveLength(0);
    } finally { stateSpy.mockRestore(); }
  });
  describe("actual lead profile identity transitions", () => {
    beforeEach(() => {
      mockLeadRoute.id = "fixture-A";
      mockGateFrames.length = 0;
      mockTimelineFrames.length = 0;
    });

    function routeFixtures() {
      const aLead = deferred<ReturnType<typeof response>>();
      const aConversation = deferred<ReturnType<typeof response>>();
      const bLead = deferred<ReturnType<typeof response>>();
      const bConversation = deferred<ReturnType<typeof response>>();
      const fixtures = new Map([
        ["/api/leads/fixture-A", aLead],
        ["/api/leads/fixture-A/conversation", aConversation],
        ["/api/leads/fixture-B", bLead],
        ["/api/leads/fixture-B/conversation", bConversation],
      ]);
      fetcher.mockImplementation((url: string) => {
        const fixture = fixtures.get(url);
        if (!fixture) throw new Error("unexpected synthetic route");
        return fixture.promise;
      });
      return { aLead, aConversation, bLead, bConversation };
    }

    async function settleLead(
      pendingLead: ReturnType<typeof routeFixtures>["aLead"],
      pendingConversation: ReturnType<typeof routeFixtures>["aConversation"],
      label: "A" | "B",
    ) {
      await act(async () => {
        pendingLead.resolve(response(200, { lead: {
          id: `fixture-${label}`, firstName: `Fixture${label}`, lastName: "Lead",
          loanPurpose: "PURCHASE",
        } }));
        pendingConversation.resolve(response(200, { logs: [{ id: `log-${label}`, channel: "sms" }] }));
      });
    }

    test("changing route ID never renders the previous loaded lead or its conversation", async () => {
      const { default: LeadProfilePage } = await import("@/app/(broker)/leads/[id]/page");
      const fixtures = routeFixtures();
      const ui = render(createElement(LeadProfilePage));
      await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
      await settleLead(fixtures.aLead, fixtures.aConversation, "A");
      expect(await screen.findByRole("heading", { name: "FixtureA Lead" })).not.toBeNull();
      expect(mockTimelineFrames.some(frame => frame.route === "fixture-A" && frame.logIds.includes("log-A"))).toBe(true);

      mockLeadRoute.id = "fixture-B";
      ui.rerender(createElement(LeadProfilePage));
      await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4));
      await settleLead(fixtures.bLead, fixtures.bConversation, "B");
      expect(await screen.findByRole("heading", { name: "FixtureB Lead" })).not.toBeNull();
      expect(screen.queryByRole("heading", { name: "FixtureA Lead" })).toBeNull();
      expect(mockGateFrames.filter(frame => frame.route === "fixture-B").map(frame => frame.leadId)).not.toContain("fixture-A");
      expect(mockTimelineFrames.filter(frame => frame.route === "fixture-B").flatMap(frame => frame.logIds)).not.toContain("log-A");
      expect(mockTimelineFrames.some(frame => frame.route === "fixture-B" && frame.logIds.includes("log-B"))).toBe(true);
    });

    test("a previous route response settling before the next route's passive execution cannot display", async () => {
      const { default: LeadProfilePage } = await import("@/app/(broker)/leads/[id]/page");
      const fixtures = routeFixtures();
      const react = jest.requireActual<typeof import("react")>("react");
      const originalEffect = react.useEffect;
      // Only invocation is needed here; no React destructor type crosses the seam.
      let nextExecution: (() => unknown) | undefined;
      // Deterministically delay only the caller's route-B passive execution.
      // The real hook cleanup and remaining React effects still run.
      const delayedEffect = jest.spyOn(react, "useEffect").mockImplementation((effect, deps) => {
        if (deps?.length === 1 && deps[0] === "fixture-B") {
          return originalEffect(() => { nextExecution = effect; }, deps);
        }
        return originalEffect(effect, deps);
      });
      try {
        const ui = render(createElement(LeadProfilePage));
        await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
        mockLeadRoute.id = "fixture-B";
        ui.rerender(createElement(LeadProfilePage));
        expect(nextExecution).toBeDefined();
        expect(fetcher).toHaveBeenCalledTimes(2); // B has not executed.
        await settleLead(fixtures.aLead, fixtures.aConversation, "A");
        const previousVisible = screen.queryByRole("heading", { name: "FixtureA Lead" }) !== null;
        expect(fetcher).toHaveBeenCalledTimes(2);
        await act(async () => { nextExecution?.(); });
        await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4));
        await settleLead(fixtures.bLead, fixtures.bConversation, "B");
        expect(await screen.findByRole("heading", { name: "FixtureB Lead" })).not.toBeNull();
        expect(previousVisible).toBe(false);
        expect(mockGateFrames.filter(frame => frame.route === "fixture-B").map(frame => frame.leadId)).not.toContain("fixture-A");
        expect(mockTimelineFrames.filter(frame => frame.route === "fixture-B").flatMap(frame => frame.logIds)).not.toContain("log-A");
      } finally { delayedEffect.mockRestore(); }
    });
  });

});
