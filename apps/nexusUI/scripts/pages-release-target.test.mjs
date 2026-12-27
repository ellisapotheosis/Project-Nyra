import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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
const approvedAt = "2026-12-27T03:21:49Z";
const updated = "2026-12-01T07:00:00Z";
const serviceId = "22222222-2222-3333-4444-555555555555";
const personalId = "33333333-2222-3333-4444-555555555555";
const familyId = "44444444-2222-3333-4444-555555555555";
const tokenIds = ["aaaaaaa1-2222-3333-4444-555555555555", "aaaaaaa2-2222-3333-4444-555555555555", "aaaaaaa3-2222-3333-4444-555555555555"];
const app = () => ({id:appId,type:"self_hosted",domain,updated_at:updated,
  destinations:[{type:"public",uri:domain,overrides:[]}]});
const policies = () => [
  {id:serviceId,decision:"non_identity",updated_at:updated,include:tokenIds.map(token_id=>({service_token:{token_id}})),require:[],exclude:[]},
  {id:personalId,decision:"allow",updated_at:updated,include:[{email:{email:"person@example.invalid"}}],require:[],exclude:[]},
  {id:familyId,decision:"allow",updated_at:updated,include:[{email:{email:"relative@example.invalid"}},{email_domain:{domain:"family.example.invalid"}}],require:[],exclude:[]}
];
// Independent expected representation. No production identities or token IDs in fixtures.
const reviewedShape = [appId, [
  [serviceId,"non_identity",["service_token","service_token","service_token"]],
  [personalId,"allow",["email"]],
  [familyId,"allow",["email","email_domain"]]
]];
const reviewed = {reviewedAt:approvedAt, fingerprint:createHash("sha256").update(JSON.stringify(reviewedShape)).digest("hex")};
test("reviewed exact personal/family rules and named service tokens authenticate without exposing identities", () => {
  assert.equal(validateAccessApplication(page([app()])), appId);
  assert.doesNotThrow(()=>validateAccessPolicies(page(policies()), appId, reviewed));
  const reordered=policies().reverse();
  reordered[0].include.reverse();
  assert.doesNotThrow(()=>validateAccessPolicies(page(reordered), appId, reviewed));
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
});
test("rejects new, replaced, modified, ambiguous, bypass or unchecked identity policies", () => {
  for (const mutate of [
    p=>p.pop(),
    p=>p.push({id:"55555555-2222-3333-4444-555555555555",decision:"allow",updated_at:updated,include:[{email:{email:"outsider@example.invalid"}}]}),
    p=>{p[0].decision="bypass";},
    p=>{p[1].include=[{everyone:{}}];},
    p=>{p[1].include=[{email:{email:"*@example.invalid"}}];},
    p=>{p[0].include[0]={any_valid_service_token:{}};},
    p=>{p[0].include[0]={service_token:{token_id:""}};},
    p=>{p[0].include[0]={service_token:{token_id:tokenIds[1]}};},
    p=>{p[2].include[1]={email_domain:{domain:"gmail.com"}};},
    p=>{p[1].updated_at="2026-12-27T03:21:50Z";},
    p=>{delete p[1].updated_at;},
    p=>{p[2].updated_at="not-a-date";},
    p=>{p[1].id=familyId;},
    p=>{p[1].require=[{everyone:{}}];},
    p=>{p[1].exclude="malformed";},
    p=>{p[2].include.push({email:{email:"another@example.invalid"}});},
  ]) {
    const records=policies(); mutate(records);
    assert.throws(()=>validateAccessPolicies(page(records), appId, reviewed));
  }
  assert.throws(()=>validateAccessPolicies(page(policies()), "55555555-2222-3333-4444-555555555555", reviewed));
  assert.throws(()=>validateAccessPolicies(page(policies()), appId, { ...reviewed, fingerprint:"0".repeat(64) }));
  assert.throws(()=>validateAccessPolicies({...page(policies()),result_info:{total_pages:2,total_count:3}}, appId, reviewed));
});
test("both a 403 and an exact login redirect require the reviewed Access proof; public host never receives credentials", async () => {
  for(const status of [403,302]){
    const calls=[];
    const fetchImpl=async (url, init)=>{
      calls.push([url,init]);
      if(url==="https://nexus.projectnyra.com/") {
        assert.equal(new Headers(init.headers).get("authorization"), null);
        assert.equal(init.redirect,"manual");
        return new Response(null,{status,headers:{Location:"https://projectnyra.cloudflareaccess.com/cdn-cgi/access/login/nexus.projectnyra.com"}});
      }
      assert.equal(new Headers(init.headers).get("authorization"),"Bearer test-token");
      assert.equal(init.redirect,"error");
      assert.equal(init.method ?? "GET","GET");
      const base=`https://api.cloudflare.com/client/v4/accounts/${"a".repeat(32)}/access/apps`;
      if(url===base+"?domain=nexus.projectnyra.com&exact=true&page=1&per_page=25")
        return Response.json(page([app()]));
      if(url===base+"/"+appId+"/policies?page=1&per_page=25")
        return Response.json(page(policies()));
      throw new Error("Unexpected request");
    };
    assert.match(await verifyAccessGate({fetchImpl,account:"a".repeat(32),token:"test-token",reviewed}),/exact Access app\/policy proof/);
    assert.equal(calls.length,3);
  }
  for (const status of [200,404,500,302]) {
    let count=0;
    await assert.rejects(verifyAccessGate({fetchImpl:async()=>{count++;return new Response(null,{status});},account:"a".repeat(32),token:"test-token",reviewed}));
    assert.equal(count,1);
  }
  await assert.rejects(verifyAccessGate({fetchImpl:async()=>new Response(null,{status:403}),account:"a".repeat(32),token:"test-token",reviewed}),/could not be read/);
});
test("Access control-plane malformed JSON never escapes in error output", async () => {
  await assert.rejects(verifyAccessGate({
    account:"a".repeat(32),token:"test-token",reviewed,
    fetchImpl:async url=>url.includes("api.cloudflare.com") ? new Response("fixture-private-marker", {status:200}) : new Response(null,{status:403})
  }), error => error.message === "Existing Access metadata could not be verified; stop." && !error.message.includes("fixture-private-marker"));
});
