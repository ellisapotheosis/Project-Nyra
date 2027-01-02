// Deliberately offline: execute the actual transpiled dormant write-plan
// adapter against in-memory mock receipts. No API client, network, or real data.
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

const identity = {
  source: "fixture-source-A",
  externalId: "fixture-event-17",
  customFields: { dedupeKey: "fixture-dedupe-9" },
};
function plan(lead = {}) {
  return {
    lead: { firstName: "Synthetic", lastName: "Fixture", email: "lead@example.invalid",
      consentStatus: "OPTED_IN", doNotContact: false, ...lead },
    campaignEnrollment: { campaignId: "fixture-campaign" },
    communicationLogs: [{ kind: "mock-planning-only" }],
    quotes: [{ quoteId: "fixture-quote" }],
    auditEvents: [{ entityType: "lead", entityId: "pending", action: "fixture-only" }],
  };
}
function record(id = "fixture-record-9", overrides = {}) {
  return { id, source: identity.source,
    customFields: { externalId: identity.externalId,
      dedupeKey: identity.customFields.dedupeKey, consentStatus: "OPTED_IN", doNotContact: false },
    ...overrides };
}
function fixture(options = {}) {
  const calls = [];
  const observed = (name, ...args) => calls.push([name, ...args]);
  const client = {
    async getContact(id) { observed("get", id); return options.get; },
    async searchContacts(query) {
      observed("search", query);
      if (!Object.hasOwn(options, "search")) return [];
      // A real adapter may enforce its requested limit. Make the fixture do
      // so, to ensure limit:1 cannot mask the second matching result.
      return Array.isArray(options.search) ? options.search.slice(0, query.limit) : options.search;
    },
    async createContact(input) {
      observed("create", input);
      return Object.hasOwn(options, "created") ? options.created : record("fixture-created-1");
    },
    async updateContact(id, input) {
      observed("update", id, input);
      return Object.hasOwn(options, "updated") ? options.updated : record(id);
    },
    async enrollCampaign(input) { observed("enroll", input); return {}; },
    async logCommunication(input) { observed("log", input); return {}; },
    async createQuote(input) { observed("quote", input); return {}; },
  };
  const audit = { async log(event) { observed("audit", event); } };
  return { calls, run: p => executeCrmWritePlan(p, client, audit) };
}
function names(h) { return h.calls.map(x => x[0]); }
function assertAssociated(h, id) {
  for (const [name, input] of h.calls) {
    if (["enroll", "log", "quote"].includes(name)) assert.equal(input.leadId, id);
    if (name === "audit") assert.equal(input.entityId, id);
  }
}

test("exact explicit target and correlated receipt preserve associated mock writes", async () => {
  const h = fixture({ get: record() });
  const result = await h.run(plan({ ...identity, id: "fixture-record-9" }));
  assert.equal(result.lead.id, "fixture-record-9");
  assert.equal(result.lead.source, "updated");
  assert.deepEqual(names(h), ["get", "update", "enroll", "log", "quote", "audit"]);
  assertAssociated(h, result.lead.id);
});
test("an exact source-scoped dedupe match preserves correlated ID", async () => {
  const h = fixture({ search: [record()] });
  const result = await h.run(plan(identity));
  assert.equal(result.lead.source, "matched");
  assert.equal(result.lead.id, "fixture-record-9");
  assert.equal(h.calls[0][1].limit, 2);
  assert.deepEqual(names(h), ["search", "update", "enroll", "log", "quote", "audit"]);
  assertAssociated(h, result.lead.id);
});
test("no match permits existing create path but does not prove durable idempotency", async () => {
  const h = fixture({ search: [] });
  const result = await h.run(plan(identity));
  assert.equal(result.lead.source, "created");
  assert.equal(result.lead.id, "fixture-created-1");
  assert.deepEqual(names(h), ["search", "create", "enroll", "log", "quote", "audit"]);
  assertAssociated(h, result.lead.id);
});
test("ordinary create without dedupe retains existing contract", async () => {
  const h = fixture();
  const result = await h.run(plan());
  assert.equal(result.lead.id, "fixture-created-1");
  assert.deepEqual(names(h), ["create", "enroll", "log", "quote", "audit"]);
});
test("explicit ID absent cannot fall back to source search or create", async () => {
  const h = fixture({ search: [record("fixture-unrelated")] });
  await assert.rejects(h.run(plan({ ...identity, id: "fixture-missing" })), /target not found/);
  assert.deepEqual(names(h), ["get"]);
});
test("unknown explicit ID without dedupe cannot become a create", async () => {
  const h = fixture();
  await assert.rejects(h.run(plan({ id: "fixture-missing" })), /target not found/);
  assert.deepEqual(names(h), ["get"]);
});
for (const [label, get] of [
  ["different ID", record("fixture-other")],
  ["missing ID", { source: identity.source, customFields: record().customFields }],
  ["numeric ID", record(42)],
  ["blank ID", record(" ")],
  ["source mismatch", record("fixture-record-9", { source: "fixture-source-B" })],
  ["external ID mismatch", record("fixture-record-9", { customFields: { ...record().customFields, externalId: "fixture-other-event" } })],
  ["dedupe key mismatch", record("fixture-record-9", { customFields: { ...record().customFields, dedupeKey: "fixture-other-key" } })],
]) test("explicit record conflict denied before mutation: " + label, async () => {
  const h = fixture({ get });
  await assert.rejects(h.run(plan({ ...identity, id: "fixture-record-9" })), /record ID|identity conflict/);
  assert.deepEqual(names(h), ["get"]);
});
for (const [label, search] of [
  ["two results including same source key", [record(), record("fixture-record-10")]],
  ["second duplicate identical ID", [record(), record()]],
  ["foreign source", [record("fixture-record-9", { source: "fixture-source-B" })]],
  ["missing source", [record("fixture-record-9", { source: undefined })]],
  ["foreign event", [record("fixture-record-9", { customFields: { ...record().customFields, externalId: "fixture-other-event" } })]],
  ["missing event", [record("fixture-record-9", { customFields: { dedupeKey: identity.customFields.dedupeKey } })]],
  ["wrong dedupe key", [record("fixture-record-9", { customFields: { ...record().customFields, dedupeKey: "other" } })]],
  ["missing record", [null]],
  ["malformed nonarray", { 0: record(), length: 1 }],
]) test("dedupe response conflict denied before mutation: " + label, async () => {
  const h = fixture({ search });
  await assert.rejects(h.run(plan(identity)), /record ID|identity conflict|dedupe response/);
  assert.deepEqual(names(h), ["search"]);
});
for (const [label, lead] of [
  ["no source", { externalId: identity.externalId, customFields: identity.customFields }],
  ["no event", { source: identity.source, customFields: identity.customFields }],
  ["bad explicit ID", { id: " " }],
  ["numeric explicit ID", { id: 4 }],
  ["control explicit ID", { id: "fixture\n9" }],
  ["oversized explicit ID", { id: "x".repeat(257) }],
  ["empty dedupe key", { ...identity, customFields: { dedupeKey: "" } }],
  ["malformed event ID", { ...identity, externalId: " " }],
  ["malformed source ID", { ...identity, source: 5 }],
  ["conflicting custom external ID", { ...identity, customFields: { ...identity.customFields, externalId: "fixture-other" } }],
]) test("invalid input identity denied before lookup: " + label, async () => {
  const h = fixture();
  await assert.rejects(h.run(plan(lead)), /identity field|source identity/);
  assert.deepEqual(names(h), []);
});
for (const [label, updated] of [
  ["foreign returned ID", record("fixture-other")],
  ["missing returned ID", {}],
  ["numeric returned ID", { id: 3 }],
  ["blank returned ID", { id: " " }],
  ["same ID but source fields absent", { id: "fixture-record-9" }],
  ["same ID but foreign source", record("fixture-record-9", { source: "fixture-source-B" })],
]) test("uncorrelated update receipt stops subsequent associations: " + label, async () => {
  const h = fixture({ get: record(), updated });
  await assert.rejects(h.run(plan({ ...identity, id: "fixture-record-9" })), /record ID|identity conflict/);
  assert.deepEqual(names(h), ["get", "update"]);
});
for (const [label, created] of [
  ["missing created ID", {}], ["numeric created ID", { id: 3 }], ["blank created ID", { id: " " }],
]) test("invalid create receipt stops subsequent associations: " + label, async () => {
  const h = fixture({ created });
  await assert.rejects(h.run(plan()), /record ID|did not return an id/);
  assert.deepEqual(names(h), ["create"]);
});

for (const [label, created] of [
  ["ID only receipt", { id: "fixture-created-1" }],
  ["wrong source", record("fixture-created-1", { source: "fixture-source-B" })],
  ["wrong event", record("fixture-created-1", { customFields: { ...record().customFields, externalId: "other" } })],
]) test("source-scoped create receipt must correlate before associations: " + label, async () => {
  const h = fixture({ search: [], created });
  await assert.rejects(h.run(plan(identity)), /record ID|identity conflict/);
  assert.deepEqual(names(h), ["search", "create"]);
});
