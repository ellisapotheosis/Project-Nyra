import assert from "node:assert/strict";
import { test } from "node:test";
import { isAccessRedirect, validateTarget } from "./pages-release-target.mjs";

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
