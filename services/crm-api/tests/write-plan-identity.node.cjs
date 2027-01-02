// Actual dormant write-plan source, isolated transpile + VM. The scoped
// methods below are fabricated contract doubles, not a Twenty adapter or proof
// of actual tenant authorization/CAS. No network, real records, or providers.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname, "../src/writePlan.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  reportDiagnostics: true,
});
assert.deepEqual(compiled.diagnostics, []);
const exportsFixture = {};
vm.runInNewContext(compiled.outputText, { exports: exportsFixture });
const { executeCrmWritePlan } = exportsFixture;

const scopeA = Object.freeze({
  tenantId: "fixture-tenant-A", ownerId: "fixture-owner-A",
  source: "fixture-source", externalId: "fixture-event-17", dedupeKey: "fixture-key-9",
});
const scopeB = Object.freeze({...scopeA, tenantId: "fixture-tenant-B", ownerId: "fixture-owner-B"});
const recordId = "fixture-record-9";
function plan(lead = {}, extra = {}) {
  return {
    lead: { firstName: "Synthetic", lastName: "Fixture",
      email: "lead@example.invalid", phone: "555-0100",
      source: scopeA.source, externalId: scopeA.externalId,
      customFields: { dedupeKey: scopeA.dedupeKey }, ...lead },
    communicationLogs: [], quotes: [], auditEvents: [], ...extra,
  };
}
function record(id = recordId, overrides = {}) {
  return { id, source: scopeA.source,
    customFields: {externalId:scopeA.externalId, dedupeKey:scopeA.dedupeKey}, ...overrides };
}
function match(overrides = {}) {
  return { scope: {...scopeA}, revision: "fixture-revision-1", record: record(), ...overrides };
}
function lookupResult(matches = [match()], overrides = {}) {
  return {status: "complete", scope: {...scopeA}, matches, ...overrides};
}
function receipt(overrides = {}) {
  return { ...match({revision:"fixture-revision-2"}), status:"committed",
    previousRevision:"fixture-revision-1", ...overrides };
}
function fixture(options = {}) {
  const calls = [];
  const mark = (name, ...args) => calls.push([name, ...args]);
  const client = {
    async getContact(id) {mark("legacy-get", id); return record();},
    async searchContacts(filter) {mark("legacy-search", filter); return [];},
    async createContact(input) {mark("legacy-create", input); return record();},
    async updateContact(id, input) {mark("legacy-update", id, input); return record(id);},
    async enrollCampaign(input) {mark("legacy-enroll", input); return {};},
    async logCommunication(input) {mark("legacy-log", input); return {};},
    async createQuote(input) {mark("legacy-quote", input); return {};},
  };
  if (!options.unqualified) {
    client.lookupScopedContacts = async request => {
      mark("lookup", request);
      if (options.lookupError) throw options.lookupError;
      if (typeof options.lookup === "function") return options.lookup(request);
      return Object.hasOwn(options, "lookup") ? options.lookup : lookupResult();
    };
    client.updateScopedContact = async request => {
      mark("update", request);
      if (options.updateError) throw options.updateError;
      return Object.hasOwn(options, "update") ? options.update : receipt();
    };
  }
  const audit = {async log(input) {mark("legacy-audit", input);}};
  return {calls, client, run: (p, s) => executeCrmWritePlan(p, client, audit, s)};
}
function names(h) {return h.calls.map(x=>x[0]);}
function isUnknown(error) {
  return error?.code === "CRM_MUTATION_OUTCOME_UNKNOWN" && error.retryable === false &&
    error.name === "CrmMutationOutcomeUnknownError" &&
    /may have committed/.test(error.message) && !error.message.includes("fixture-secret-canary");
}
function noLegacy(h) {assert.equal(names(h).some(n=>n.startsWith("legacy-")), false);}

test("qualified synthetic exact target requests scoped lookup and conditional update only", async()=>{
  const h=fixture();
  const result=await h.run(plan({id:recordId}),scopeA);
  assert.equal(result.lead.id,recordId);
  assert.equal(result.lead.source,"updated");
  assert.deepEqual(names(h),["lookup","update"]);
  const lookup=h.calls[0][1], update=h.calls[1][1];
  assert.equal(lookup.expectedRecordId,recordId);
  assert.equal(lookup.limit,2);
  assert.deepEqual(Object.keys(lookup).sort(),["expectedRecordId","limit","scope"]);
  assert.equal(lookup.scope.tenantId,scopeA.tenantId);
  assert.equal(lookup.scope.ownerId,scopeA.ownerId);
  assert.equal(update.recordId,recordId);
  assert.equal(update.expectedRevision,"fixture-revision-1");
  assert.deepEqual(Object.keys(update.payload).sort(),["email","name","phone"]);
  assert.deepEqual(Array.from(result.communications),[]);
  assert.deepEqual(Array.from(result.quotes),[]);
  assert.deepEqual(Array.from(result.auditEvents),[]);
});
test("source-key match depends on tenant/owner/source/event, not contact details",async()=>{
  const h=fixture();
  const result=await h.run(plan({email:"changed@example.invalid",phone:"555-0111"}),scopeA);
  assert.equal(result.lead.source,"matched");
  assert.equal(result.lead.id,recordId);
  const request=h.calls[0][1];
  assert.deepEqual(names(h),["lookup","update"]);
  assert.equal(request.expectedRecordId,undefined);
  assert.equal(request.scope.externalId,scopeA.externalId);
  assert.equal(request.scope.dedupeKey,scopeA.dedupeKey);
  assert.equal(request.scope.source,scopeA.source);
  assert.equal("email" in request,false);assert.equal("phone" in request,false);
  assert.equal(h.calls[1][1].payload.email,"changed@example.invalid");
  assert.equal(h.calls[1][1].payload.phone,"555-0111");
});
for(const [label,p,s] of [
  ["no independent scope",plan({id:recordId}),undefined],
  ["forged plan tenant cannot replace scope",plan({id:recordId,tenantId:scopeA.tenantId}),undefined],
  ["no source on ordinary create",plan({source:undefined,externalId:undefined,customFields:undefined}),scopeA],
  ["no tenant",plan(),{...scopeA,tenantId:""}],
  ["no owner",plan(),{...scopeA,ownerId:undefined}],
  ["different plan source",plan({source:"fixture-other-source"}),scopeA],
  ["different plan external event",plan({externalId:"fixture-other-event"}),scopeA],
  ["different dedupe key",plan({customFields:{dedupeKey:"fixture-other-key"}}),scopeA],
  ["forged custom external ID",plan({customFields:{dedupeKey:scopeA.dedupeKey,externalId:"fixture-other"}}),scopeA],
  ["invalid explicit ID",plan({id:" "}),scopeA],
  ["numeric explicit ID",plan({id:3}),scopeA],
  ["control ID",plan({id:"fixture\n9"}),scopeA],
  ["oversize ID",plan({id:"x".repeat(257)}),scopeA],
])test("unqualified input denied before any adapter call: "+label,async()=>{
  const h=fixture();
  await assert.rejects(h.run(p,s),/scope is unqualified or conflicting/);
  assert.deepEqual(names(h),[]);
});
test("legacy Twenty-like client without scoped methods is denied before lookup, even with matching source",async()=>{
  const h=fixture({unqualified:true});
  await assert.rejects(h.run(plan({id:recordId}),scopeA),/scoped adapter unavailable/);
  assert.deepEqual(names(h),[]);
});
for(const missing of ["lookupScopedContacts","updateScopedContact"])test("partial scoped adapter denied: "+missing,async()=>{
  const h=fixture();delete h.client[missing];
  await assert.rejects(h.run(plan(),scopeA),/scoped adapter unavailable/);
  assert.deepEqual(names(h),[]);
});
for(const [label,p] of [
  ["enrollment",plan({}, {campaignEnrollment:{campaignId:"fixture"}})],
  ["communications",plan({}, {communicationLogs:[{kind:"fixture"}]})],
  ["quote",plan({}, {quotes:[{quoteId:"fixture"}]})],
  ["audit",plan({}, {auditEvents:[{entityType:"lead",entityId:"pending",action:"fixture"}]})],
  ["affirmative consent",plan({consentStatus:"OPTED_IN"})],
  ["negative consent",plan({doNotContact:true})],
  ["false DNC",plan({doNotContact:false})],
  ["stage",plan({stage:"fixture-stage"})],
  ["arbitrary custom field",plan({customFields:{dedupeKey:scopeA.dedupeKey,consentEmail:true}})],
  ["rawPayload injection",plan({customFields:{dedupeKey:scopeA.dedupeKey,rawPayload:{}}})],
  ["tenant from customFields",plan({customFields:{dedupeKey:scopeA.dedupeKey,tenantId:scopeB.tenantId}})],
])test("unqualified side effect denied before lookup: "+label,async()=>{
  const h=fixture();
  await assert.rejects(h.run(p,scopeA),/unqualified dependent or protected writes/);
  assert.deepEqual(names(h),[]);
});
for(const [label,result] of [
  ["no match",lookupResult([])],
  ["two matches",lookupResult([match(),match({record:record("fixture-record-10")})])],
  ["duplicate ID despite source match",lookupResult([match(),match()])],
  ["incomplete lookup",lookupResult([match()],{status:"partial"})],
  ["scope mismatch",lookupResult([match()],{scope:scopeB})],
  ["malformed matches",lookupResult(null)],
  ["unavailable",undefined],
])test("unqualified lookup never becomes create: "+label,async()=>{
  const h=fixture({lookup:result});
  await assert.rejects(h.run(plan(),scopeA),/source match unavailable or ambiguous/);
  assert.deepEqual(names(h),["lookup"]);
});
test("missing explicit target also cannot create",async()=>{
  const h=fixture({lookup:lookupResult([])});
  await assert.rejects(h.run(plan({id:recordId}),scopeA),/creation disabled/);
  assert.deepEqual(names(h),["lookup"]);
});
test("20 concurrent source-key misses produce zero create/update calls",async()=>{
  const h=fixture({lookup:lookupResult([])});
  const results=await Promise.allSettled(Array.from({length:20},()=>h.run(plan(),scopeA)));
  assert.equal(results.every(r=>r.status==="rejected"),true);
  assert.equal(names(h).filter(x=>x==="lookup").length,20);
  assert.equal(names(h).filter(x=>x==="update"||x==="legacy-create").length,0);
  noLegacy(h);
});
for(const [label,candidate] of [
  ["foreign row scope",match({scope:scopeB})],
  ["wrong owner",match({scope:{...scopeA,ownerId:scopeB.ownerId}})],
  ["missing revision",match({revision:undefined})],
  ["invalid revision",match({revision:" "})],
  ["missing record ID",match({record:{}})],
  ["numeric record ID",match({record:record(42)})],
  ["different exact record ID",match({record:record("fixture-other")})],
  ["foreign record source",match({record:record(recordId,{source:"fixture-other"})})],
  ["legacy rawPayload-only source",match({record:{id:recordId,source:"DEFAULT",rawPayload:{source:scopeA.source,externalId:scopeA.externalId,dedupeKey:scopeA.dedupeKey}}})],
  ["foreign record event",match({record:record(recordId,{customFields:{externalId:"fixture-other",dedupeKey:scopeA.dedupeKey}})})],
  ["foreign record dedupe",match({record:record(recordId,{customFields:{externalId:scopeA.externalId,dedupeKey:"fixture-other"}})})],
])test("lookup identity mismatch denied before update: "+label,async()=>{
  const h=fixture({lookup:lookupResult([candidate])});
  await assert.rejects(h.run(plan({id:recordId}),scopeA),/record identity conflict/);
  assert.deepEqual(names(h),["lookup"]);
});
test("tenant B using same opaque IDs cannot update A's returned record",async()=>{
  const h=fixture({lookup:lookupResult([match()],{scope:scopeB})});
  await assert.rejects(h.run(plan({id:recordId}),scopeB),/record identity conflict/);
  assert.deepEqual(names(h),["lookup"]);
  assert.equal(h.calls[0][1].scope.tenantId,scopeB.tenantId);
});
test("lookup provider error is pre-mutation and fixed without raw diagnostics",async()=>{
  const h=fixture({lookupError:Error("fixture-secret-canary")});
  await assert.rejects(h.run(plan(),scopeA),e=>e.message==="CRM write plan scoped lookup unavailable" && !isUnknown(e));
  assert.deepEqual(names(h),["lookup"]);
});
for(const [label,result] of [
  ["empty receipt",undefined],
  ["not committed",receipt({status:"pending"})],
  ["wrong previous revision",receipt({previousRevision:"fixture-older"})],
  ["unchanged revision",receipt({revision:"fixture-revision-1"})],
  ["foreign tenant scope",receipt({scope:scopeB})],
  ["foreign owner",receipt({scope:{...scopeA,ownerId:scopeB.ownerId}})],
  ["wrong record ID",receipt({record:record("fixture-other")})],
  ["missing record ID",receipt({record:{}})],
  ["legacy rawPayload only",receipt({record:{id:recordId,source:"DEFAULT",rawPayload:{source:scopeA.source,externalId:scopeA.externalId,dedupeKey:scopeA.dedupeKey}}})],
  ["wrong event ID",receipt({record:record(recordId,{customFields:{externalId:"fixture-other",dedupeKey:scopeA.dedupeKey}})})],
])test("issued update receipt uncertainty requires reconciliation: "+label,async()=>{
  const h=fixture({update:result});
  await assert.rejects(h.run(plan({id:recordId}),scopeA),isUnknown);
  assert.deepEqual(names(h),["lookup","update"]);
});
test("issued update transport rejection is unknown and is not automatically replayed",async()=>{
  const h=fixture({updateError:Error("fixture-secret-canary")});
  await assert.rejects(h.run(plan({id:recordId}),scopeA),isUnknown);
  assert.deepEqual(names(h),["lookup","update"]);
});
test("scope and payload snapshot are not changed by a mutable plan during lookup",async()=>{
  let release;
  const deferred=new Promise(resolve=>{release=resolve;});
  const h=fixture({lookup:()=>deferred});
  const p=plan({id:recordId});
  const mutableScope={...scopeA};
  const pending=h.run(p,mutableScope);
  await Promise.resolve();
  p.lead.id="fixture-other";p.lead.email="different@example.invalid";
  mutableScope.tenantId=scopeB.tenantId;
  release(lookupResult());
  const result=await pending;
  assert.equal(result.lead.id,recordId);
  const update=h.calls[1][1];
  assert.equal(update.scope.tenantId,scopeA.tenantId);
  assert.equal(update.recordId,recordId);
  assert.equal(update.payload.email,"lead@example.invalid");
  assert.deepEqual(names(h),["lookup","update"]);
});

test("successful receipt returns only correlated identity, never arbitrary record payload",async()=>{
  const h=fixture({update:receipt({record:record(recordId,{
    email:"fixture@example.invalid",rawPayload:{internal:"fixture-secret-canary"},
    customFields:{externalId:scopeA.externalId,dedupeKey:scopeA.dedupeKey,unqualified:"fixture-secret-canary"}
  })})});
  const result=await h.run(plan({id:recordId}),scopeA);
  assert.deepEqual(Object.keys(result.lead.record).sort(),["customFields","id","source"]);
  assert.deepEqual(Object.keys(result.lead.record.customFields).sort(),["dedupeKey","externalId"]);
  assert.equal(JSON.stringify(result).includes("fixture-secret-canary"),false);
  assert.deepEqual(names(h),["lookup","update"]);
});
