"use strict";
// Offline regression: committed metadata tool handlers on real SDK in-memory
// transport and injected fake Twenty responses. Never start a server/socket
// or instantiate an actual GraphQL/network client.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

const service = path.resolve(__dirname, "..");
const depsRoot = process.env.NYRA_FIXTURE_SERVICE_DEPS || service;
const localRequire = createRequire(path.join(depsRoot, "package.json"));
const ts = localRequire("typescript");
const zod = localRequire("zod");
const { McpServer } = localRequire("@modelcontextprotocol/sdk/server/mcp.js");
const { Client } = localRequire("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = localRequire("@modelcontextprotocol/sdk/inMemory.js");
const { CallToolResultSchema } = localRequire("@modelcontextprotocol/sdk/types.js");
const canary = "FAKE_METADATA_ERROR_CANARY_NOT_A_SECRET";
const expected = {
  list_all_objects: "Error listing objects: Metadata request failed.",
  get_object_schema: "Error getting object schema: Metadata request failed.",
  get_field_metadata: "Error getting field metadata: Metadata request failed.",
};
const method = {
  list_all_objects: "listAllObjects",
  get_object_schema: "getObjectSchema",
  get_field_metadata: "getFieldMetadata",
};
const args = {
  list_all_objects: { includeCustom: true, includeSystem: false, activeOnly: true, groupBy: "type" },
  get_object_schema: { objectName: "fixtureObject", includeSystemFields: false },
  get_field_metadata: { objectName: "fixtureObject", includeCustom: true, includeSystem: false, activeOnly: true },
};
function compile(relative, dependencies, consoleSink = { log() {}, warn() {}, error() {} }) {
  const filename = path.join(service, "src", relative);
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    fileName: filename,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  const deny = () => { throw new Error("Unexpected dependency or network request"); };
  new Function("require", "module", "exports", "fetch", "console", code)(
    name => Object.hasOwn(dependencies, name) ? dependencies[name] : deny(),
    mod, mod.exports, deny, consoleSink,
  );
  return mod.exports;
}
function registrations(client) {
  const sinks = [];
  const { registerMetadataTools } = compile("tools/metadata.ts", {
    zod, "@modelcontextprotocol/sdk/server/mcp.js": { McpServer },
  }, { log: (...x) => sinks.push(x), warn: (...x) => sinks.push(x), error: (...x) => sinks.push(x) });
  const handlers = new Map();
  registerMetadataTools({
    tool(name, description, schema, handler) {
      handlers.set(name, { description, schema, handler });
    },
  }, client);
  assert.equal(handlers.size, 3);
  return { handlers, registerMetadataTools, sinks };
}
function failing(value, sync = false) {
  const fail = sync ? () => { throw value; } : async () => { throw value; };
  return Object.fromEntries(Object.values(method).map(name => [name, fail]));
}
function safeResult(result, name) {
  // Check the boolean before matching unknown output; do not print raw canaries.
  assert.equal(result.isError, true, "Tool failure must be marked isError");
  assert.equal(result.content.length, 1);
  assert.equal(result.content[0].type, "text");
  assert.equal(result.content[0].text === expected[name], true, "Fixed metadata failure text required");
  assert.equal(JSON.stringify(result).includes(canary), false, "Synthetic canary escaped");
  assert.ok(CallToolResultSchema.safeParse(result).success, "Invalid MCP result envelope");
}
async function inMemory(clientImpl, action) {
  const { registerMetadataTools, sinks } = registrations(clientImpl);
  const server = new McpServer({ name: "fixture-metadata-server", version: "0.0.0" });
  registerMetadataTools(server, clientImpl);
  const client = new Client({ name: "fixture-metadata-client", version: "0.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  try {
    await client.connect(clientTransport);
    return await action(client, sinks);
  } finally {
    await client.close();
    await server.close();
  }
}

for (const name of Object.keys(method)) {
  test(name + " masks rejected provider error and sets isError", async () => {
    const error = new Error("Bearer " + canary + " body cookie query cause stack");
    error.cause = { authorization: canary };
    const h = registrations(failing(error));
    safeResult(await h.handlers.get(name).handler(args[name]), name);
    assert.equal(h.sinks.length, 0);
  });
  test(name + " masks non-Error without reading properties or coercion", async () => {
    let touched = 0;
    const error = { get message() { touched++; throw new Error(canary); }, [Symbol.toPrimitive]() { touched++; throw new Error(canary); } };
    const h = registrations(failing(error, true));
    const result = await h.handlers.get(name).handler(args[name]);
    assert.equal(touched, 0);
    safeResult(result, name);
    assert.equal(h.sinks.length, 0);
  });
  test(name + " never invokes hostile Error.message getter", async () => {
    let touched = 0;
    const error = new Error("fixture");
    Object.defineProperty(error, "message", { get() { touched++; return canary; } });
    const h = registrations(failing(error));
    const result = await h.handlers.get(name).handler(args[name]);
    assert.equal(touched, 0, "Error getter must not be evaluated");
    safeResult(result, name);
    assert.equal(h.sinks.length, 0);
  });
  test(name + " never inspects a thrown proxy prototype", async () => {
    let touched = 0;
    const error = new Proxy({}, { getPrototypeOf() { touched++; throw new Error("fixture proxy trap"); } });
    const h = registrations(failing(error, true));
    const result = await h.handlers.get(name).handler(args[name]);
    assert.equal(touched, 0);
    safeResult(result, name);
  });
  test(name + " malformed response fails with fixed envelope, not optimistic empty", async () => {
    const h = registrations(Object.fromEntries(Object.values(method).map(key => [key, async () => null])));
    safeResult(await h.handlers.get(name).handler(args[name]), name);
  });
  test(name + " SDK in-memory tools/call preserves isError and fixed text", async () => {
    await inMemory(failing(new Error(canary)), async (client, sinks) => {
      const result = await client.callTool({ name, arguments: args[name] });
      safeResult(result, name);
      assert.equal(sinks.length, 0);
    });
  });
}
const object = (extra = {}) => ({
  id: "fixture-object-id", labelSingular: "Fixture Object", labelPlural: "Fixture Objects",
  nameSingular: "fixtureObject", namePlural: "fixtureObjects", isCustom: false,
  isSystem: false, isActive: true, description: "Fixture description", ...extra,
});
const field = (extra = {}) => ({
  id: "fixture-field-id", label: "Fixture Field", name: "fixtureField", type: "TEXT",
  isCustom: false, isSystem: false, isActive: true, isNullable: false,
  description: "Fixture field description", ...extra,
});
function successful() {
  const invocations = [];
  const standard = object(), custom = object({ labelSingular: "Fixture Custom", nameSingular: "fixtureCustom", isCustom: true });
  const system = object({ labelSingular: "Fixture System", nameSingular: "fixtureSystem", isSystem: true });
  const ordinary = field(), hidden = field({ label: "Fixture Hidden", name: "fixtureHidden", isSystem: true, type: "UUID" });
  const client = {
    listAllObjects: async opt => {
      invocations.push(["list", opt]); return { standard: [standard], custom: [custom], system: [system], totalCount: 3, standardCount: 1, customCount: 1, systemCount: 1 };
    },
    getObjectSchema: async name => {
      invocations.push(["schema", name]); return { object: standard, fields: [ordinary, hidden] };
    },
    getFieldMetadata: async opt => {
      invocations.push(["fields", opt]); return opt.objectName === "fixtureEmpty" ? [] : [ordinary, hidden];
    },
  };
  return { client, invocations };
}
function successText(result) {
  assert.equal(result.isError, undefined, "Successful output should remain unchanged");
  assert.equal(result.content.length, 1);
  assert.equal(result.content[0].type, "text");
  assert.ok(CallToolResultSchema.safeParse(result).success);
  return result.content[0].text;
}
test("successful grouped list preserves format, counts, system inclusion and flags", async () => {
  const { client, invocations } = successful(), h = registrations(client);
  const output = successText(await h.handlers.get("list_all_objects").handler({ ...args.list_all_objects, includeSystem: true }));
  assert.match(output, /Twenty CRM Objects Summary/);
  assert.match(output, /Total Objects\*\*: 3/);
  assert.match(output, /Fixture Object \(fixtureObject\)/);
  assert.match(output, /Fixture Custom \(fixtureCustom\)/);
  assert.match(output, /Fixture System \(fixtureSystem\)/);
  assert.deepEqual(invocations, [["list", { includeCustom: true, includeSystem: true, activeOnly: true }]]);
});
test("successful flat list preserves format and suppresses system group by default", async () => {
  const { client } = successful(), h = registrations(client);
  const output = successText(await h.handlers.get("list_all_objects").handler({ ...args.list_all_objects, groupBy: "none" }));
  assert.match(output, /Twenty CRM Objects \(2 total\)/);
  assert.match(output, /Fixture description/);
  assert.doesNotMatch(output, /fixtureSystem/);
});
test("successful schema keeps existing system-field filtering", async () => {
  const { client, invocations } = successful(), h = registrations(client);
  const handler = h.handlers.get("get_object_schema").handler;
  const ordinary = successText(await handler(args.get_object_schema));
  assert.match(ordinary, /Fixture Object Schema/);
  assert.match(ordinary, /Fixture Field/);
  assert.doesNotMatch(ordinary, /fixtureHidden/);
  const full = successText(await handler({ ...args.get_object_schema, includeSystemFields: true }));
  assert.match(full, /fixtureHidden/);
  assert.deepEqual(invocations, [["schema", "fixtureObject"], ["schema", "fixtureObject"]]);
});
test("successful fields preserve formatting, option forwarding and true empty", async () => {
  const { client, invocations } = successful(), h = registrations(client);
  const handler = h.handlers.get("get_field_metadata").handler;
  const output = successText(await handler({ ...args.get_field_metadata, fieldType: "TEXT" }));
  assert.match(output, /Field Metadata Summary/);
  assert.match(output, /Field Type Filter\*\*: TEXT/);
  assert.match(output, /Fixture Field/);
  assert.deepEqual(invocations[0], ["fields", { ...args.get_field_metadata, fieldType: "TEXT" }]);
  assert.equal(successText(await handler({ ...args.get_field_metadata, objectName: "fixtureEmpty" })), "No fields found matching the specified criteria.");
});
test("SDK validation and default arguments still operate before client invocation", async () => {
  const { client: impl, invocations } = successful();
  await inMemory(impl, async client => {
    const list = await client.listTools();
    assert.deepEqual(list.tools.map(tool => tool.name).sort(), Object.keys(method).sort());
    const failed = await client.callTool({ name: "list_all_objects", arguments: { groupBy: "fixture-invalid" } });
    assert.equal(failed.isError, true);
    assert.equal(invocations.length, 0, "Invalid argument reached fake CRM");
    const result = await client.callTool({ name: "list_all_objects", arguments: {} });
    assert.match(successText(result), /Twenty CRM Objects Summary/);
    assert.deepEqual(invocations, [["list", { includeCustom: true, includeSystem: false, activeOnly: true }]]);
  });
});
test("actual TwentyClient metadata not-found failure cannot echo requested selector", async () => {
  class GraphQLClient {
    async request() { return { objects: { edges: [] } }; }
  }
  const { TwentyClient } = compile("client/twenty-client.ts", { "graphql-request": { GraphQLClient } });
  const client = new TwentyClient({ apiKey: "fixture-not-a-credential", baseUrl: "https://fixture.invalid" });
  const h = registrations(client);
  safeResult(await h.handlers.get("get_object_schema").handler({ objectName: canary }), "get_object_schema");
});
