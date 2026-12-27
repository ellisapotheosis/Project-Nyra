// Read-only target guard. Never print Cloudflare API responses or credentials.
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

const projectName = "projectnyra-nexus";
const alias = `${projectName}.pages.dev`;
const customDomain = "nexus.projectnyra.com";
const accessHost = "projectnyra.cloudflareaccess.com";
const repository = "ellisapotheosis/project-nyra";

class TargetMismatch extends Error {}

function requireMatch(ok, message) {
  if (!ok) throw new TargetMismatch(message);
}

export function validateTarget(projectResponse, domainResponse) {
  const project = projectResponse?.result;
  const records = domainResponse?.result;
  requireMatch(projectResponse?.success === true && project?.name === projectName &&
    project?.subdomain === alias && project?.production_branch === "main",
  "Existing Nexus project identity or production branch did not match.");
  const runtime = project.deployment_configs?.production;
  requireMatch(runtime?.compatibility_date === "2026-03-06" &&
    Array.isArray(runtime.compatibility_flags) &&
    runtime.compatibility_flags.length === 1 &&
    runtime.compatibility_flags[0] === "nodejs_compat",
  "Current Pages runtime differs from the tested compatibility settings.");
  if (project.source != null) {
    const { type, config } = project.source;
    requireMatch(type === "github" &&
      `${config?.owner}/${config?.repo_name}`.toLowerCase() === repository &&
      config?.production_branch === "main",
    "Existing project has a different Git source.");
  }
  // The Pages alias is not a custom domain. Accept it in project metadata only.
  requireMatch(Array.isArray(project.domains) &&
    project.domains.every(name => name === alias || name === customDomain),
  "Project has unexpected or unverified custom domains.");
  requireMatch(domainResponse?.success === true && Array.isArray(records) &&
    domainResponse?.result_info?.total_pages <= 1 &&
    domainResponse?.result_info?.total_count === records.length &&
    records.length <= 1 &&
    records.every(record => record?.name === customDomain && record?.status === "active"),
  "Custom-domain inventory is incomplete, unexpected, or not active.");
  const attached = records.length === 1;
  requireMatch(project.domains.includes(customDomain) === attached,
    "Project and domain inventories disagree.");
  // Capture the previous production deployment identifier for a rollback if needed.
  const previous = project.canonical_deployment?.id;
  requireMatch(project.canonical_deployment?.environment === "production" && typeof previous === "string" && /^[a-zA-Z0-9-]{8,80}$/.test(previous),
    "No verified previous production deployment for rollback.");
  return { attached, previous };
}

export function isAccessRedirect(response) {
  if (![302, 303, 307, 308].includes(response.status)) return false;
  try {
    const u = new URL(response.headers.get("location"));
    return u.protocol === "https:" && u.hostname === accessHost &&
      u.pathname === "/cdn-cgi/access/login/" + customDomain;
  } catch { return false; }
}

// A generic unauthenticated 403 is not proof of Access. If the CI request
// is denied instead of redirected, independently verify the exact existing
// self-hosted Access app and its policies through the read-only control plane.
// Never alter a policy, request a wider token, or follow an Access redirect.
function exactSinglePage(response) {
  const records = response?.result;
  requireMatch(response?.success === true && Array.isArray(records) &&
    response?.result_info?.total_pages === 1 &&
    response?.result_info?.total_count === records.length,
  "Access metadata inventory is incomplete.");
  return records;
}
const exactHost = value => [customDomain, customDomain + "/", "https://" + customDomain, "https://" + customDomain + "/"].includes(value);
export function validateAccessApplication(response) {
  const apps = exactSinglePage(response);
  requireMatch(apps.length === 1, "Access application identity is ambiguous.");
  const app = apps[0];
  requireMatch(app?.type === "self_hosted" && typeof app.id === "string" &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(app.id),
  "Expected a single self-hosted Access application.");
  if (app.domain != null && app.domain !== "") {
    requireMatch(exactHost(app.domain), "Access application domain differs.");
  }
  if (app.destinations != null) {
    requireMatch(Array.isArray(app.destinations), "Access destinations are not verifiable.");
  }
  const destinations = app.destinations ?? [];
  if (destinations.length) {
    requireMatch(destinations.every(d => d?.type === "public" && exactHost(d.uri) &&
      (d.overrides == null || (Array.isArray(d.overrides) && d.overrides.length === 0))),
    "Access destination differs or has a public path override.");
  } else {
    const legacy = app.self_hosted_domains ?? (app.domain ? [app.domain] : []);
    requireMatch(Array.isArray(legacy) && legacy.length > 0 && legacy.every(exactHost),
      "Access application's intended hostname is not verifiable.");
  }
  requireMatch(app.options_preflight_bypass !== true, "Access application has an unreviewed bypass setting.");
  return app.id;
}

// Reviewed in the authenticated Cloudflare dashboard on 2026-12-27.
// Fingerprint commits only the application/policy UUIDs, decisions, and selector
// types/cardinality; no addresses, private domains, token IDs or credentials.
// The Cloudflare policy revision timestamps must predate the review, so an edit
// of a reviewed reusable policy (even a same-shape identity change) fails closed.
const reviewedBoundary = Object.freeze({
  reviewedAt: "2026-12-27T03:21:49Z",
  fingerprint: "a47489e9a7b9ca948b5becb0bb529535be294d5cc50b474842b2ea573e7b6008"
});
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const emailPattern = /^[a-zA-Z0-9.!#$%&'+/=?^_{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
const domainPattern = /^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
// A shared public email provider is not a restricted organization.
const publicDomains = new Set(["gmail.com","googlemail.com","outlook.com","hotmail.com","live.com","yahoo.com","icloud.com","aol.com","proton.me","protonmail.com"]);
const singleton = (value, key) => value != null && typeof value === "object" &&
  !Array.isArray(value) && Object.keys(value).length === 1 && Object.hasOwn(value, key);

function specificSelector(rule, decision) {
  if (decision === "allow") {
    if (singleton(rule,"email") && singleton(rule.email,"email") &&
        typeof rule.email.email === "string" && emailPattern.test(rule.email.email))
      return ["email",rule.email.email.toLowerCase()];
    if (singleton(rule,"email_domain") && singleton(rule.email_domain,"domain") &&
        typeof rule.email_domain.domain === "string" && domainPattern.test(rule.email_domain.domain) &&
        !publicDomains.has(rule.email_domain.domain.toLowerCase()))
      return ["email_domain",rule.email_domain.domain.toLowerCase()];
  }
  if (decision === "non_identity" && singleton(rule,"service_token") &&
      singleton(rule.service_token,"token_id") && typeof rule.service_token.token_id === "string" &&
      uuid.test(rule.service_token.token_id))
    return ["service_token",rule.service_token.token_id.toLowerCase()];
  return null;
}
const validReviewedDate = (value, cutoff) => typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) && Date.parse(value) <= cutoff;

export function validateAccessPolicies(response, appId, reviewed = reviewedBoundary) {
  const policies = exactSinglePage(response);
  const cutoff = Date.parse(reviewed?.reviewedAt ?? "");
  requireMatch(typeof appId === "string" && uuid.test(appId) &&
    Number.isFinite(cutoff) && /^[a-f0-9]{64}$/.test(reviewed?.fingerprint ?? ""),
    "Reviewed Access policy boundary is unavailable.");
  requireMatch(policies.length === 3 && new Set(policies.map(p => p?.id)).size === policies.length &&
    policies.filter(p => p?.decision === "allow").length === 2 &&
    policies.filter(p => p?.decision === "non_identity").length === 1,
    "Access policy inventory differs from the reviewed restricted boundary.");
  const shape = policies.map(policy => {
    requireMatch(typeof policy?.id === "string" && uuid.test(policy.id) &&
      validReviewedDate(policy.updated_at, cutoff) &&
      Array.isArray(policy.include) && policy.include.length > 0 &&
      (policy.require == null || (Array.isArray(policy.require) && policy.require.length === 0)) &&
      (policy.exclude == null || (Array.isArray(policy.exclude) && policy.exclude.length === 0)),
      "An Access policy has changed since review or has unverified rules.");
    const selectors = policy.include.map(rule => specificSelector(rule,policy.decision));
    requireMatch(selectors.every(Boolean) &&
      new Set(selectors.map(selector => JSON.stringify(selector))).size === selectors.length,
      "Access policy contains a broad, duplicate or unknown identity selector.");
    return [policy.id.toLowerCase(),policy.decision,selectors.map(([kind]) => kind).sort()];
  }).sort((a,b) => a[0].localeCompare(b[0]));
  const fingerprint = createHash("sha256").update(JSON.stringify([appId.toLowerCase(),shape])).digest("hex");
  requireMatch(fingerprint === reviewed.fingerprint,
    "Access application or attached policy configuration differs from the reviewed boundary.");
}

async function readAccessProof(fetchImpl, account, token, reviewed) {
  requireMatch(/^[a-f0-9]{32}$/i.test(account ?? "") && !!token,
    "Existing Access read credential was not available.");
  const api = `https://api.cloudflare.com/client/v4/accounts/${account}/access/apps`;
  const get = async url => {
    const response = await fetchImpl(url, {
      method: "GET", headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      redirect: "error", signal: AbortSignal.timeout(12000)
    });
    requireMatch(response.ok, "Existing Access app/policies could not be read with the scoped credential; stop.");
    return response.json();
  };
  const appResponse = await get(api +
    "?domain=" + encodeURIComponent(customDomain) + "&exact=true&page=1&per_page=25");
  const app = validateAccessApplication(appResponse);
  validateAccessPolicies(await get(api + "/" + app + "/policies?page=1&per_page=25"),app,reviewed);
}

export async function verifyAccessGate({
  fetchImpl = fetch, account = process.env.CLOUDFLARE_ACCOUNT_ID,
  token = process.env.CLOUDFLARE_API_TOKEN, reviewed = reviewedBoundary
} = {}) {
  const response = await fetchImpl(`https://${customDomain}/`, {
    headers: { Accept: "text/html" },
    redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(12000)
  });
  const verified = isAccessRedirect(response);
  const status = response.status;
  await response.body?.cancel();
  requireMatch(verified || status === 403,
    `Existing Nexus hostname did not return expected Access denial (HTTP ${status}); stop.`);
  // A generic denial or login redirect alone cannot prove that the identity
  // boundary has not broadened. Both require the reviewed control-plane proof.
  try {
    await readAccessProof(fetchImpl, account, token, reviewed);
  } catch (error) {
    if (error instanceof TargetMismatch) throw error;
    throw new TargetMismatch("Existing Access metadata could not be verified; stop.");
  }
  return verified ? "exact Access login redirect and exact Access app/policy proof"
    : "unauthenticated HTTP 403 and exact Access app/policy proof";
}

async function main() {
  const id = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  requireMatch(/^[a-f0-9]{32}$/i.test(id ?? "") && !!token,
    "Existing Cloudflare credential pair is unavailable.");
  const origin = `https://api.cloudflare.com/client/v4/accounts/${id}/pages/projects/${projectName}`;
  async function get(suffix) {
    const response = await fetch(origin + suffix, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      redirect: "error", signal: AbortSignal.timeout(12000)
    });
    requireMatch(response.ok, "Existing Pages target could not be read.");
    return response.json();
  }
  const [project, domains] = await Promise.all([get(""), get("/domains?page=1&per_page=25")]);
  const result = validateTarget(project, domains);
  requireMatch(result.attached, "Existing Nexus custom hostname is not active on the intended Pages project.");
  const accessProof = await verifyAccessGate();
  console.log(`Existing Nexus project verified; ${accessProof}; custom-domain binding: ${result.attached ? "active" : "not attached"}; previous deployment: ${result.previous}. No settings were modified.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Avoid printing fetch errors with account identifiers, URLs, or API bodies.
  main().catch((error) => {
    // Only our static allowlisted mismatch messages, never raw network or API errors.
    console.error(error instanceof TargetMismatch
      ? `Nexus target preflight failed: ${error.message} No deployment permitted.`
      : "Nexus target preflight failed while reading existing settings or Access state; no deployment permitted.");
    process.exitCode = 1;
  });
}
