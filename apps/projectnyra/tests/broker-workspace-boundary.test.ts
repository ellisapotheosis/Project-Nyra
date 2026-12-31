const settings = [
  "NYRA_ENABLE_MOCKS", "NYRA_BROKER_READS_ENABLED", "CRM_API_URL", "CRM_API_KEY",
  "TWENTY_MCP_URL", "TWENTY_CRM_URL", "TWENTY_CRM_API_KEY",
  "CAMPAIGN_ENGINE_URL", "QUOTE_API_URL", "QUOTE_API_SECRET",
  "OPENCLAW_PUBLIC_BASE_URL", "OPENCLAW_CHAT_PATH", "OPENCLAW_GATEWAY_TOKEN",
  "OPENCLAW_DEFAULT_MODEL", "NYRA_CHAT_INTERNAL_PROXY_TOKEN",
  "NYRA_SUPABASE_AUTH_ORIGIN", "NYRA_SUPABASE_PUBLISHABLE_KEY", "NYRA_BROKER_OWNER_USER_ID",
];
const previous = Object.fromEntries(settings.map(key => [key, process.env[key]]));
const originalFetch = global.fetch;
const upstream = jest.fn(async (url: string) => ({
  ok: true, json: async () => url.endsWith("/api/leads") ? [] :
    [{id: "synthetic-only", borrower: "Synthetic Canary", amount: 400000, updatedAt: null}],
}));

beforeEach(() => {
  for (const key of settings) delete process.env[key];
  upstream.mockClear();
  global.fetch = upstream as unknown as typeof fetch;
});
afterEach(() => {
  global.fetch = originalFetch;
  for (const key of settings) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
});

async function workspace(env: Record<string,string|undefined>) {
  for (const [key,value] of Object.entries(env)) if (value !== undefined) process.env[key]=value;
  let result: Awaited<ReturnType<typeof import("@/lib/crm-data").getCrmWorkspaceData>> | undefined;
  await jest.isolateModulesAsync(async () => {
    const { getCrmWorkspaceData } = await import("@/lib/crm-data");
    result = await getCrmWorkspaceData();
  });
  return result!;
}

test("workspace stays unavailable without an explicitly isolated demo", async () => {
  expect(await workspace({})).toMatchObject({source:"unavailable",leads:[],applications:[]});
  expect(upstream).not.toHaveBeenCalled();
});

test("an isolated demo preserves synthetic workspace records", async () => {
  const result=await workspace({NYRA_ENABLE_MOCKS:"true"});
  expect(result.source).toBe("mock");
  expect(result.leads.length).toBeGreaterThan(0);
  expect(upstream).not.toHaveBeenCalled();
});

test.each([
  {CRM_API_URL:"http://crm-api:4001",CRM_API_KEY:"synthetic-fixture-key",NYRA_BROKER_READS_ENABLED:"true"},
  {NYRA_ENABLE_MOCKS:"true",CRM_API_URL:"http://crm-api:4001"},
  {NYRA_ENABLE_MOCKS:"true",TWENTY_MCP_URL:"http://twenty-mcp:8080"},
  {NYRA_ENABLE_MOCKS:"true",TWENTY_CRM_URL:"http://twenty:3000"},
  {NYRA_ENABLE_MOCKS:"true",TWENTY_CRM_API_KEY:"synthetic-fixture-key"},
])("unqualified workspace fails closed even with configured upstreams (%j)",async env=>{
  const result=await workspace(env);
  expect(upstream).not.toHaveBeenCalled();
  expect(result).toMatchObject({source:"unavailable",leads:[],applications:[],recentActivity:[]});
});

test.each(["applications", "crm"])("unqualified %s page shows unavailable rather than fake metrics or private records", async route => {
  Object.assign(process.env,{CRM_API_URL:"http://crm-api:4001",CRM_API_KEY:"synthetic-fixture-key"});
  await jest.isolateModulesAsync(async ()=>{
    const page=(route==="applications" ? await import("@/app/(broker)/applications/page") : await import("@/app/(broker)/crm/page")).default;
    const {renderToStaticMarkup}=require("react-dom/server.node");
    const html=renderToStaticMarkup(await page());
    expect(html).toContain("Workspace data unavailable");
    expect(html).not.toContain("Synthetic Canary");
    expect(html).not.toContain("14 Days");
  });
  expect(upstream).not.toHaveBeenCalled();
});
