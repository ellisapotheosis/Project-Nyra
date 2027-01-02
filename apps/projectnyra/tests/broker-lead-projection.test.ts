import { fetchPrivateCrmRead } from "@/lib/server/broker-access-policy";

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
});
test("duplicate IDs reject complete list rather than conflating rows", async () => {
  expect(await read([{id:"fixture", firstName:"A"},{id:"fixture", firstName:"B"}])).toEqual({ok:false,status:503});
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
test.each(["not-email","missing@domain","a@b..c","a b@example.invalid","a@example.invalid\n","a<@example.invalid",""])("malformed email is omitted: %p", async value => {
  const result=await read([{id:"fixture",email:{primaryEmail:value}}]);
  expect(result.ok).toBe(true);
  if(result.ok) expect((result.data.leads[0] as Record<string,unknown>).email).toBeUndefined();
});
test.each(["abc123","12","1".repeat(16),"++15550123456","+1 555\n0123456","placeholder",""])("malformed phone is omitted: %p", async value => {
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
  expect(JSON.stringify(result)).not.toContain("do-not-return");
  expect(result.data.leads).toHaveLength(2);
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
