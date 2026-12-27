import { request } from "@/lib/api/base";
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
