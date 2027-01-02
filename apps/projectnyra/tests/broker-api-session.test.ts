import { request, ApiError } from "@/lib/api/base";
import { act, renderHook } from "@testing-library/react";
import { useApi } from "@/lib/api/hooks";
import { crmApi } from "@/lib/api/crm";
import { brokerOwnerAuthorization } from "@/lib/broker-browser-session";
jest.mock("@/lib/broker-browser-session",()=>({brokerOwnerAuthorization:jest.fn()}));
const authorize=brokerOwnerAuthorization as jest.Mock;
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

  test("settling an unmounted hook does not populate a later independent mount", async () => {
    const mounted = renderHook(() => useApi(crmApi.getLeads));
    const pending = deferred<ReturnType<typeof response>>();
    fetcher.mockReturnValueOnce(pending.promise);
    let older!: Promise<unknown>;
    await act(async () => { older = mounted.result.current.execute(); await Promise.resolve(); });
    mounted.unmount();
    const current = renderHook(() => useApi(crmApi.getLeads));
    fetcher.mockResolvedValueOnce(response(200, { leads: [] }));
    await act(async () => { await current.result.current.execute(); });
    let historical: unknown;
    await act(async () => { pending.resolve(response(200, { leads: [lead] })); historical = await older; });
    expect(historical).toEqual({ leads: [lead] });
    expect(current.result.current.data).toEqual({ leads: [] });
    expect(current.result.current.isLoading).toBe(false);
  });
});
