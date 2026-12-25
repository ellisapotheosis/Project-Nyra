import { brokerReadAccess, brokerMutationUnavailable, brokerDemoReadAccess, fetchPrivateCrmRead } from "@/lib/server/broker-access-policy";

const owner = "11111111-2222-4333-8444-555555555555";
const other = "21111111-2222-4333-8444-555555555555";
const jwt = "fixtureheader.fixturepayload.fixturesignature";
const demoEnv = { NYRA_ENABLE_MOCKS: "true" };
const liveEnv = {
  NYRA_BROKER_READS_ENABLED: "true",
  NYRA_BROKER_OWNER_USER_ID: owner,
  NYRA_SUPABASE_AUTH_ORIGIN: "http://supabase-kong:8000",
  NYRA_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture_unsigned",
  CRM_API_URL: "http://crm-api:4001",
  CRM_API_KEY: "fixture-private-key",
};
const header = (value: string | null) => ({ headers: { get: () => value } }) as unknown as Request;
const ok = (id: string, role="authenticated") => ({ ok: true, status: 200, json: async () => ({ id, role }) }) as Response;

test("default and ambiguous modes fail closed; demo requires explicit isolated fixture mode", async () => {
  const fetcher = jest.fn();
  expect(await brokerReadAccess(header(null), {}, fetcher)).toEqual({kind:"denied", status:503});
  expect(await brokerReadAccess(header(null), demoEnv, fetcher)).toEqual({kind:"demo"});
  for (const env of [
    {...demoEnv, CRM_API_URL:"http://crm-api:4001"},
    {...demoEnv, OPENCLAW_GATEWAY_TOKEN:"fixture"},
    {...demoEnv, NYRA_BROKER_READS_ENABLED:"true"},
    {...liveEnv, NYRA_SUPABASE_AUTH_ORIGIN:"https://external.invalid"},
    {...liveEnv, CRM_API_URL:"http://crm-api:4001/other"},
    {...liveEnv, NYRA_SUPABASE_PUBLISHABLE_KEY:"sb_secret_fixture_do_not_use"},
  ]) {
    expect(await brokerReadAccess(header("Bearer "+jwt), env, fetcher)).toEqual({kind:"denied",status:503});
  }
  expect(brokerDemoReadAccess(demoEnv)).toEqual({kind:"demo"});
  expect(brokerDemoReadAccess(liveEnv)).toEqual({kind:"denied",status:503});
  expect(fetcher).not.toHaveBeenCalled();
});

test("requires an authenticated exact owner; never trusts a caller ID or user metadata", async () => {
  const fetcher = jest.fn();
  expect(await brokerReadAccess(header(null),liveEnv,fetcher)).toEqual({kind:"denied",status:401});
  expect(await brokerReadAccess(header("Bearer malformed"),liveEnv,fetcher)).toEqual({kind:"denied",status:401});
  expect(fetcher).not.toHaveBeenCalled();
  fetcher.mockResolvedValueOnce(ok(other)).mockResolvedValueOnce(ok(owner,"anon")).mockResolvedValueOnce(ok(owner));
  expect(await brokerReadAccess(header("Bearer "+jwt),liveEnv,fetcher)).toEqual({kind:"denied",status:403});
  expect(await brokerReadAccess(header("Bearer "+jwt),liveEnv,fetcher)).toEqual({kind:"denied",status:403});
  const access = await brokerReadAccess(header("Bearer "+jwt),liveEnv,fetcher);
  expect(access.kind).toBe("owner");
  expect(fetcher).toHaveBeenLastCalledWith("http://supabase-kong:8000/auth/v1/user",expect.objectContaining({
    method:"GET",redirect:"error",cache:"no-store",
    headers:{apikey:liveEnv.NYRA_SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+jwt,Accept:"application/json"},
  }));
});

test("transport and auth errors fail closed; only fixed read paths reach private CRM", async () => {
  const fetcher=jest.fn().mockRejectedValueOnce(new Error("fixture sensitive provider body")).mockResolvedValueOnce(ok(owner));
  expect(await brokerReadAccess(header("Bearer "+jwt),liveEnv,fetcher)).toEqual({kind:"denied",status:503});
  const access=await brokerReadAccess(header("Bearer "+jwt),liveEnv,fetcher);
  if (access.kind!=="owner") throw Error("expected verified fixture owner");
  const crmFetch=jest.fn().mockResolvedValue({ok:true,status:200,json:async()=>[]});
  expect(await fetchPrivateCrmRead(access,"/api/leads",crmFetch)).toEqual({ok:true,data:{leads:[]}});
  expect(crmFetch).toHaveBeenCalledWith("http://crm-api:4001/api/leads",expect.objectContaining({method:"GET",redirect:"error",cache:"no-store",headers:{"x-api-key":liveEnv.CRM_API_KEY,Accept:"application/json"}}));
  for (const path of ["/api/leads/../admin","/api/leads/?bad=true","/api/admin","https://external.invalid"]) {
    expect(await fetchPrivateCrmRead(access,path,crmFetch)).toEqual({ok:false,status:400});
  }
  expect(crmFetch).toHaveBeenCalledTimes(1);
  crmFetch.mockResolvedValueOnce({ok:true,json:async()=>[{id:"synthetic-id",firstName:"Example",email:{primaryEmail:"synthetic@example.invalid"},loanAmount:{amountMicros:"450000000000",currencyCode:"USD"},rawPayload:{marker:"private-fixture"}}]});
  const normalized = await fetchPrivateCrmRead(access,"/api/leads",crmFetch);
  expect(normalized).toMatchObject({ok:true,data:{leads:[{id:"synthetic-id",firstName:"Example",email:"synthetic@example.invalid",loanAmount:450000}]}});
  expect(JSON.stringify(normalized)).not.toContain("private-fixture");
  crmFetch.mockResolvedValueOnce({ok:true,json:async()=>({unexpected:"shape"})});
  expect(await fetchPrivateCrmRead(access,"/api/leads",crmFetch)).toEqual({ok:false,status:503});
  expect(brokerMutationUnavailable()).toEqual({kind:"denied",status:503});
});
