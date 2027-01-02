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

describe("private CRM lead projection", () => {
  let diagnostic: jest.SpyInstance;
  beforeEach(() => { diagnostic = jest.spyOn(console, "warn").mockImplementation(() => undefined); });
  afterEach(() => { diagnostic.mockRestore(); });

  const access = {kind:"owner" as const, crmOrigin:"http://crm-api:4001", crmKey:"synthetic-fixture-key-only"};
  async function read(body: unknown) {
    const upstream = jest.fn(async () => ({ok:true,status:200,json:async()=>body} as Response));
    const result = await fetchPrivateCrmRead(access,"/api/leads",upstream);
    expect(upstream).toHaveBeenCalledTimes(1);
    return result;
  }
  const invalidIds = [
    "", " ", " fixture", "fixture ", "fixture\nA", "fixture\n", "fixture\r", "\u0000fixture",
    ".", "..", "/fixture", "fixture/other", "fixture\\other",
    "fixture?next=other", "fixture#x", "%2e%2e", "fixture%2Fother",
    "x".repeat(129),
  ];
  test.each(invalidIds)("malformed opaque ID fails closed without alias %p", async id => {
    expect(await read([{id:"valid-fixture"},{id}])).toEqual({ok:false,status:503});
    expect(diagnostic.mock.calls).toEqual([["[nyra-broker] lead_projection_rejected", "invalid_id"]]);
  });
  test("duplicate IDs reject complete list rather than conflating rows", async () => {
    expect(await read([{id:"fixture", firstName:"A"},{id:"fixture", firstName:"B"},{id:"fixture"}])).toEqual({ok:false,status:503});
    expect(diagnostic.mock.calls).toEqual([["[nyra-broker] lead_projection_rejected", "duplicate_id"]]);
  });
  test.each([
    ["blank", ""],["spaces","  "],["line break","fixture\ntext"],
    ["control","fixture\u0000text"],["bidi override","fixture\u202etext"],["non-string",{}],
    ["Unicode line separator","fixture\u2028text"],["Unicode paragraph separator","fixture\u2029text"],
    ["oversize","x".repeat(257)],
  ])("invalid optional text and status omitted: %s", async (_label,value) => {
    const result = await read([{id:"fixture",firstName:value,lastName:value,loanPurpose:value,propertyState:value,source:value,status:value}]);
    expect(result.ok).toBe(true);
    if(!result.ok) throw new Error("fixture not normalized");
    const row=result.data.leads[0] as Record<string,unknown>;
    for(const key of ["firstName","lastName","loanPurpose","propertyState","source","status"]) expect(row[key]).toBeUndefined();
    expect(row.stage).toBeUndefined();
    expect(row.consentStatus).toBeUndefined();
  });
  test.each([
    "not-email", "missing@domain", "a@b..c", "a b@example.invalid", "a@example.invalid\n", "a<@example.invalid", "",
    "a..b@example.invalid", ".a@example.invalid", "a.@example.invalid", "a@bad_domain.invalid",
    "a@-example.invalid", "a@example-.invalid", "a@domain.123", "a@x.".concat("b".repeat(64)),
    "a".repeat(65) + "@example.invalid", "a@example.invalid?cc=other@example.invalid",
    "a?cc=other@example.invalid", "a?subject=fixture@example.invalid", "a#fixture@example.invalid",
    "a%3Fcc=fixture@example.invalid", "a&cc=fixture@example.invalid", "a,b@example.invalid",
    "a;b@example.invalid", "a=b@example.invalid", "a@foo%2einvalid",
  ])("malformed email is omitted: %p", async value => {
    const result=await read([{id:"fixture",email:{primaryEmail:value}}]);
    expect(result.ok).toBe(true);
    if(result.ok) expect((result.data.leads[0] as Record<string,unknown>).email).toBeUndefined();
  });
  test.each(["abc123","12","1".repeat(16),"++15550123456","+1 555\n0123456","placeholder","","+1 (555) 012-3456 ext 42","+1 (555) 012-3456;ext=42"])("malformed phone is omitted: %p", async value => {
    const result=await read([{id:"fixture",phone:{primaryPhoneNumber:value}}]);
    expect(result.ok).toBe(true);
    if(result.ok) expect((result.data.leads[0] as Record<string,unknown>).phone).toBeUndefined();
  });
  test("valid opaque IDs, Unicode display names, contact labels and exact USD amount preserved without private payload", async () => {
    const result = await read([
      {id:"opaque:fixture-1.abc",firstName:"  Áda  ",lastName:"王",email:{primaryEmail:"fixture@example.invalid"},phone:{primaryPhoneNumber:"+1 (555) 012-3456"},status:"  PROVIDER_LABEL  ",loanAmount:{amountMicros:"450000000000",currencyCode:"USD"},rawPayload:{fixture:"do-not-return"},stage:"unverified",consentStatus:"OPTED_IN"},
      {id:"opaque:fixture-2"}
    ]);
    expect(result.ok).toBe(true);
    if(!result.ok) throw new Error("fixture not normalized");
    expect(result.data.leads[0]).toMatchObject({id:"opaque:fixture-1.abc",firstName:"Áda",lastName:"王",email:"fixture@example.invalid",phone:"+1 (555) 012-3456",status:"PROVIDER_LABEL",loanAmount:450000});
    const row=result.data.leads[0] as Record<string,unknown>;
    expect(row.stage).toBeUndefined();expect(row.consentStatus).toBeUndefined();
    expect(row).not.toHaveProperty("rawPayload");
    expect(Object.keys(row).sort()).toEqual(["email","firstName","id","lastName","loanAmount","loanPurpose","phone","propertyState","source","status"].sort());
    expect(JSON.stringify(result)).not.toContain("do-not-return");
    expect(result.data.leads).toHaveLength(2);
    expect(result.data.leads[1]).toMatchObject({id:"opaque:fixture-2"});
    expect(diagnostic).not.toHaveBeenCalled();
  });
  test("valid empty list and distinct case-sensitive opaque IDs preserved", async () => {
    expect(await read([])).toEqual({ok:true,data:{leads:[]}});
    const result=await read([{id:"fixture-A"},{id:"fixture-a"}]);
    expect(result.ok).toBe(true);
    if(result.ok) expect(result.data.leads.map((x:unknown)=>(x as {id:string}).id)).toEqual(["fixture-A","fixture-a"]);
  });
  test("invalid currency and malformed contact objects remain unavailable", async () => {
    const result=await read([{id:"fixture",email:["synthetic"],phone:{"primaryPhoneNumber":42},loanAmount:{amountMicros:"42",currencyCode:"EUR"}}]);
    expect(result.ok).toBe(true);
    if(result.ok) expect(result.data.leads[0]).toMatchObject({email:undefined,phone:undefined,loanAmount:undefined});
  });


  test("safe direct mailto contact retains normal plus addressing and DNS labels", async () => {
    const result = await read([{id:"fixture",email:{primaryEmail:"Fixture.User+tag@sub-domain.example.invalid"}}]);
    expect(result).toMatchObject({ok:true,data:{leads:[{id:"fixture",email:"Fixture.User+tag@sub-domain.example.invalid"}]}});
    expect(diagnostic).not.toHaveBeenCalled();
  });

  test("diagnostic sink failure never widens a rejected projection", async () => {
    diagnostic.mockImplementation(() => { throw new Error("fixture log failure"); });
    expect(await read([{id:"fixture"},{id:"fixture"}])).toEqual({ok:false,status:503});
    expect(diagnostic.mock.calls).toEqual([["[nyra-broker] lead_projection_rejected", "duplicate_id"]]);
  });
});
