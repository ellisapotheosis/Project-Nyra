import assert from "node:assert/strict";
import { test } from "node:test";
import { isAccessRedirect, validateTarget, validateAccessApplication, validateAccessPolicies, verifyAccessGate } from "./pages-release-target.mjs";

const alias = "projectnyra-nexus.pages.dev";
const domain = "nexus.projectnyra.com";
function fixture(attached = true) {
  return [
    { success: true, result: { name: "projectnyra-nexus", subdomain: alias,
      production_branch: "main", canonical_deployment: {id: "previous-1234", environment: "production"},
      deployment_configs: {production: {compatibility_date:"2026-03-06", compatibility_flags:["nodejs_compat"]}},
      domains: attached ? [domain] : [],
      source: {type: "github", config: {owner: "ellisapotheosis", repo_name: "Project-Nyra", production_branch: "main"}} } },
    { success: true, result_info: { total_pages: 1, total_count: attached ? 1 : 0 },
      result: attached ? [{name: domain, status: "active"}] : [] }
  ];
}
test("accepts only the existing main project, with or without its intended custom domain", () => {
  assert.deepEqual(validateTarget(...fixture()), {attached: true, previous:"previous-1234"});
  assert.deepEqual(validateTarget(...fixture(false)), {attached: false, previous:"previous-1234"});
  const input = fixture(); input[0].result.source = null;
  assert.equal(validateTarget(...input).attached, true);
});
test("rejects wrong project, branch, repository, extra/inactive domain, missing rollback and incomplete pagination", () => {
  for (const change of [
    ([p]) => { p.result.name = "projectnyra-live"; },
    ([p]) => { p.result.subdomain = "other.pages.dev"; },
    ([p]) => { p.result.production_branch = "preview"; },
    ([p]) => { p.result.source.config.repo_name = "other"; },
    ([p]) => { p.result.domains.push("app.projectnyra.com"); },
    ([p]) => { p.result.canonical_deployment = null; },
    ([p]) => { p.result.canonical_deployment.environment = "preview"; },
    ([p]) => { p.result.deployment_configs.production.compatibility_date = "2025-01-01"; },
    ([p]) => { p.result.deployment_configs.production.compatibility_flags = []; },
    ([, d]) => { d.result[0].status = "pending"; },
    ([, d]) => { d.result[0].name = "projectnyra.com"; },
    ([, d]) => { d.result_info.total_pages = 2; },
    ([, d]) => { d.result_info.total_count = 2; },
    ([, d]) => { d.success = false; },
    ([p]) => { p.result.domains = []; },
  ]) {
    const input = fixture(); change(input);
    assert.throws(() => validateTarget(...input));
  }
});
test("Access check accepts HTTPS Cloudflare Access login redirects only", () => {
  const response = (status, location) => ({status, headers: new Headers({location})});
  assert.equal(isAccessRedirect(response(302, "https://projectnyra.cloudflareaccess.com/cdn-cgi/access/login/nexus.projectnyra.com")), true);
  assert.equal(isAccessRedirect(response(200, "https://projectnyra.cloudflareaccess.com/cdn-cgi/access/login/nexus.projectnyra.com")), false);
  assert.equal(isAccessRedirect(response(302, "https://cloudflareaccess.com.evil.example/cdn-cgi/access/login/nexus")), false);
  assert.equal(isAccessRedirect(response(302, "http://projectnyra.cloudflareaccess.com/cdn-cgi/access/login/nexus.projectnyra.com")), false);
  assert.equal(isAccessRedirect(response(302, "https://projectnyra.cloudflareaccess.com/other")), false);
  assert.equal(isAccessRedirect(response(302, "https://other.cloudflareaccess.com/cdn-cgi/access/login/nexus.projectnyra.com")), false);
  assert.equal(isAccessRedirect(response(302, "https://projectnyra.cloudflareaccess.com/cdn-cgi/access/login/app.projectnyra.com")), false);
  assert.equal(isAccessRedirect(response(403, "https://projectnyra.cloudflareaccess.com/cdn-cgi/access/login/nexus.projectnyra.com")), false);
});

const appId = "11111111-2222-3333-4444-555555555555";
const page = result => ({success:true, result_info:{total_pages:1,total_count:result.length},result});
const allowEmail = {decision:"allow",include:[{email:{email:"operator@projectnyra.com"}}]};
const app = () => ({id:appId,type:"self_hosted",domain,
  destinations:[{type:"public",uri:domain,overrides:[]}]});
test("restricted Access metadata proof accepts exact self-hosted application and authenticated policies", () => {
  assert.equal(validateAccessApplication(page([app()])), appId);
  assert.equal(validateAccessApplication(page([{id:appId,type:"self_hosted",domain}])), appId);
  validateAccessPolicies(page([allowEmail,{decision:"deny"}]));
  validateAccessPolicies(page([{decision:"allow",include:[{everyone:{}}],
    require:[{email:{email:"operator@projectnyra.com"}}]}]));
  validateAccessPolicies(page([{decision:"allow",include:[{email_domain:{domain:"projectnyra.com"}}]}]));
});
test("rejects unrelated, ambiguous, public override, incomplete or bypass Access metadata", () => {
  for (const change of [
    p => {p.result.push(app());},
    p => {p.result[0].domain="app.projectnyra.com";},
    p => {p.result[0].type="saas";},
    p => {p.result[0].destinations[0].uri="*.projectnyra.com";},
    p => {p.result[0].destinations[0].overrides=[{behavior:"public",path_pattern:"/"}];},
    p => {p.result[0].options_preflight_bypass=true;},
    p => {p.result_info.total_pages=2;},
    p => {p.success=false;},
    p => {p.result=[];},
  ]) {
    const response=page([app()]); change(response);
    assert.throws(()=>validateAccessApplication(response));
  }
  for (const result of [[], [{decision:"deny"}], [{decision:"allow"}], [allowEmail,{decision:"bypass"}],
    [allowEmail,{decision:"non_identity"}], [allowEmail,{}],
    [{decision:"allow",include:[{everyone:{}}]}],
    [{decision:"allow",include:[{email:{email:"*@example.invalid"}}]}],
    [{decision:"allow",include:[{email_domain:{domain:"gmail.com"}}]}],
    [{decision:"allow",include:[{email:{email:"someone@external.invalid"}}]}],
    [{...allowEmail,include:[...allowEmail.include,{everyone:{}}]}],
    [allowEmail,{decision:"allow",include:[{group:{id:"unreviewed"}}]}]]) {
    assert.throws(()=>validateAccessPolicies(page(result)));
  }
});
test("only an HTTP 403 invokes exact read-only Access proof and never sends authorization to the public host", async () => {
  const calls=[];
  const fetchImpl=async (url, init)=>{
    calls.push([url,init]);
    if(url==="https://nexus.projectnyra.com/") {
      assert.equal(new Headers(init.headers).get("authorization"), null);
      return new Response(null,{status:403});
    }
    assert.equal(new Headers(init.headers).get("authorization"),"Bearer test-token");
    const account="a".repeat(32);
    const base=`https://api.cloudflare.com/client/v4/accounts/${account}/access/apps`;
    if(url===base+"?domain=nexus.projectnyra.com&exact=true&page=1&per_page=25")
      return Response.json(page([app()]));
    if(url===base+"/"+appId+"/policies?page=1&per_page=25")
      return Response.json(page([allowEmail]));
    throw new Error("Unexpected request");
  };
  assert.match(await verifyAccessGate({fetchImpl,account:"a".repeat(32),token:"test-token"}),/403 and exact Access/);
  assert.equal(calls.length,3);
  const allowed=async()=>new Response(null,{status:302,headers:{Location:"https://projectnyra.cloudflareaccess.com/cdn-cgi/access/login/nexus.projectnyra.com"}});
  assert.equal(await verifyAccessGate({fetchImpl:allowed}),"exact Access login redirect");
  for (const status of [200,404,500]) {
    let count=0;
    await assert.rejects(verifyAccessGate({fetchImpl:async()=>{count++;return new Response(null,{status});},account:"a".repeat(32),token:"test-token"}));
    assert.equal(count,1);
  }
  await assert.rejects(verifyAccessGate({fetchImpl:async()=>new Response(null,{status:403}),account:"a".repeat(32),token:"test-token"}),/could not be read/);
});

test("Access control-plane malformed JSON never escapes in error output", async () => {
  await assert.rejects(verifyAccessGate({
    account:"a".repeat(32),token:"test-token",
    fetchImpl:async url=>url.includes("api.cloudflare.com") ? new Response("fixture-private-marker", {status:200}) : new Response(null,{status:403})
  }), error => error.message === "Existing Access metadata could not be verified; stop." && !error.message.includes("fixture-private-marker"));
});
