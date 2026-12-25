jest.mock("next/server", () => ({
  NextResponse: {
    json: (body: unknown, init: { status?: number; headers?: Record<string, string> } = {}) => ({
      status: init.status ?? 200, headers: init.headers ?? {}, json: async () => body,
    }),
  },
}));

import { GET as listLeads } from "@/app/api/leads/route";
import { GET as listApplications } from "@/app/api/applications/route";
import { GET as listCampaigns, POST as createCampaign } from "@/app/api/campaigns/route";
import { GET as leadDetail } from "@/app/api/leads/[id]/route";
import { GET as leadConversation } from "@/app/api/leads/[id]/conversation/route";
import { PATCH as updateLeadCampaign } from "@/app/api/leads/[id]/campaign/route";
import { GET as campaignDetail, PUT as updateCampaign, DELETE as deleteCampaign } from "@/app/api/campaigns/[id]/route";
import { GET as pipeline } from "@/app/api/dashboard/pipeline/route";
import { GET as loanTypes } from "@/app/api/quote/loan-types/route";
import { POST as compare } from "@/app/api/quote/compare-loan-types/route";
import { POST as approve } from "@/app/api/quotes/[id]/approve/route";

const envKeys = ["NYRA_ENABLE_MOCKS", "NYRA_BROKER_READS_ENABLED", "CRM_API_URL", "CRM_API_KEY", "CAMPAIGN_ENGINE_URL", "QUOTE_API_URL", "QUOTE_API_SECRET", "OPENCLAW_PUBLIC_BASE_URL", "OPENCLAW_CHAT_PATH", "OPENCLAW_GATEWAY_TOKEN", "OPENCLAW_DEFAULT_MODEL", "NYRA_CHAT_INTERNAL_PROXY_TOKEN", "NYRA_SUPABASE_AUTH_ORIGIN", "NYRA_SUPABASE_PUBLISHABLE_KEY", "NYRA_BROKER_OWNER_USER_ID"];
const saved = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
const originalFetch = global.fetch;
let fetcher: jest.Mock;
const request = { headers: { get: () => null }, json: jest.fn(() => { throw new Error("Must not read request body"); }) } as unknown as Request;
const context = { params: Promise.resolve({id:"synthetic-not-real"}) };
const readers = [() => listLeads(request), () => listApplications(), () => listCampaigns(), () => leadDetail(request, context), () => leadConversation(request, context), () => campaignDetail(request, context), () => pipeline(), () => loanTypes()];
const writers = [createCampaign,updateLeadCampaign,updateCampaign,deleteCampaign,approve,compare];

beforeEach(() => {
  for (const key of envKeys) delete process.env[key];
  fetcher = jest.fn(() => { throw new Error("unexpected upstream"); });
  global.fetch = fetcher as typeof fetch;
});
afterEach(() => {
  for (const key of envKeys) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  global.fetch = originalFetch;
});

test("all unqualified data routes fail closed without reading body, credentials or provider traffic", async () => {
  for (const settings of [{}, { NYRA_ENABLE_MOCKS:"true", CRM_API_URL:"http://crm-api:4001" }, {CRM_API_URL:"http://crm-api:4001",CRM_API_KEY:"fixture-private-key"}]) {
    for (const key of envKeys) delete process.env[key];
    Object.assign(process.env,settings);
    for (const invoke of [...readers,...writers.map(fn=>()=>fn(request))]) {
      const result = await invoke();
      expect(result.status).toBe(503);
      expect((result.headers as unknown as Record<string,string>)["Cache-Control"]).toBe("private, no-store");
    }
  }
  expect(request.json).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});

test("isolated demo reads identify mock data; writes cannot claim success", async () => {
  process.env.NYRA_ENABLE_MOCKS="true";
  for (const invoke of [()=>listLeads(request),()=>listApplications(),()=>listCampaigns(),()=>pipeline(),()=>loanTypes()]) {
    const result = await invoke();
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({source:"mock"});
  }
  for (const fn of writers.filter(fn=>fn!==compare)) expect((await fn(request)).status).toBe(503);
  expect(fetcher).not.toHaveBeenCalled();
  expect(request.json).not.toHaveBeenCalled();
});

test("only a bounded authenticated owner list can contact private CRM; response omits raw data", async () => {
  const owner = "11111111-2222-4333-8444-555555555555";
  Object.assign(process.env,{
    NYRA_BROKER_READS_ENABLED:"true",NYRA_BROKER_OWNER_USER_ID:owner,
    NYRA_SUPABASE_AUTH_ORIGIN:"http://supabase-kong:8000",NYRA_SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture_unsigned",
    CRM_API_URL:"http://crm-api:4001",CRM_API_KEY:"fixture-private-key",
  });
  expect((await listLeads(request)).status).toBe(401);
  expect(fetcher).not.toHaveBeenCalled();
  const authed = {headers:{get:()=>"Bearer synthetic.header.signature"}} as unknown as Request;
  fetcher.mockResolvedValueOnce({ok:true,json:async()=>({id:owner,role:"authenticated"})})
    .mockResolvedValueOnce({ok:true,json:async()=>[{id:"fixture",firstName:"Sample",rawPayload:{test:"DO_NOT_RETURN"}}]});
  const result = await listLeads(authed);
  expect(result.status).toBe(200);
  const data = await result.json();
  expect(data).toMatchObject({source:"crm",leads:[{id:"fixture",firstName:"Sample"}]});
  expect(JSON.stringify(data)).not.toContain("DO_NOT_RETURN");
  expect(fetcher.mock.calls.map(call=>call[0])).toEqual(["http://supabase-kong:8000/auth/v1/user","http://crm-api:4001/api/leads"]);
});

test("synthetic arithmetic rejects extra borrower fields, invalid numbers and oversized bodies", async () => {
  process.env.NYRA_ENABLE_MOCKS="true";
  const { TextDecoder: NodeDecoder } = await import("node:util");
  const oldDecoder = global.TextDecoder;
  global.TextDecoder = NodeDecoder as typeof TextDecoder;
  function bodyRequest(value: string): Request {
    let sent=false;
    return {headers:{get:(name:string)=>name==="content-type"?"application/json":null},body:{getReader:()=>({
      read:async()=>{if(sent)return {done:true};sent=true;return {done:false,value:Buffer.from(value)};},
      cancel:async()=>{}, releaseLock:()=>{},
    })}} as unknown as Request;
  }
  try {
    const sample={property_value:450000,loan_amount:360000,annual_interest_rate:6.5,term_years:30,credit_score:740};
    const response=await compare(bodyRequest(JSON.stringify(sample)));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({source:"mock",disclaimer:expect.stringContaining("Illustrative")});
    for (const body of [JSON.stringify({...sample,borrower:"synthetic"}),JSON.stringify({...sample,term_years:0}),JSON.stringify({...sample,credit_score:999}),"x".repeat(8200)]) {
      expect((await compare(bodyRequest(body))).status).toBe(400);
    }
    expect(fetcher).not.toHaveBeenCalled();
  } finally {global.TextDecoder=oldDecoder;}
});
