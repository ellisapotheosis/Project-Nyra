// Read-only target guard. Never print Cloudflare API responses or credentials.
import { pathToFileURL } from "node:url";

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

function isNarrowIdentity(rule) {
  if (!rule || typeof rule !== "object" || Object.keys(rule).length !== 1) return false;
  const email = rule.email?.email;
  const ownedDomains = ["projectnyra.com", "ratehunter.net"];
  if (typeof email === "string" &&
      /^[a-zA-Z0-9.!#$%&'+/=?^_{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(email))
    return ownedDomains.includes(email.split("@")[1].toLowerCase());
  // Only the project's known owned domains, not a public email provider or
  // an unresolved group/identity provider that may contain everyone.
  return typeof rule.email_domain?.domain === "string" && ownedDomains.includes(rule.email_domain.domain.toLowerCase());
}

function restrictedAllow(policy) {
  if (!Array.isArray(policy.include) || policy.include.length === 0) return false;
  if (policy.require != null && !Array.isArray(policy.require)) return false;
  // Include rules are OR; every branch must constrain identity, unless an
  // explicit narrow Require rule (AND) restricts every included principal.
  return policy.include.every(isNarrowIdentity) ||
    (policy.require ?? []).some(isNarrowIdentity);
}

export function validateAccessPolicies(response) {
  const policies = exactSinglePage(response);
  requireMatch(policies.length > 0 && policies.some(p => p?.decision === "allow") &&
    policies.every(p => p?.decision === "deny" ||
      (p?.decision === "allow" && restrictedAllow(p))),
  "Access allow policies do not establish a reviewed restricted identity boundary.");
}

async function readAccessProof(fetchImpl, account, token) {
  requireMatch(/^[a-f0-9]{32}$/i.test(account ?? "") && !!token,
    "Access login was denied and an existing read credential was not available.");
  const api = `https://api.cloudflare.com/client/v4/accounts/${account}/access/apps`;
  const get = async url => {
    const response = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      redirect: "error", signal: AbortSignal.timeout(12000)
    });
    requireMatch(response.ok, "Existing Access app/policies could not be read with the scoped credential; stop.");
    return response.json();
  };
  const app = validateAccessApplication(await get(api +
    "?domain=" + encodeURIComponent(customDomain) + "&exact=true&page=1&per_page=25"));
  validateAccessPolicies(await get(api + "/" + app + "/policies?page=1&per_page=25"));
}

export async function verifyAccessGate({
  fetchImpl = fetch, account = process.env.CLOUDFLARE_ACCOUNT_ID,
  token = process.env.CLOUDFLARE_API_TOKEN
} = {}) {
  const response = await fetchImpl(`https://${customDomain}/`, {
    headers: { Accept: "text/html" },
    redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(12000)
  });
  const verified = isAccessRedirect(response);
  const status = response.status;
  await response.body?.cancel();
  if (verified) return "exact Access login redirect";
  // HTTP 403 alone is insufficient. Read-only Access proof is required, and
  // only for this specific denied hostname. Do not retry against another route.
  if (status === 403) {
    try {
      await readAccessProof(fetchImpl, account, token);
    } catch (error) {
      if (error instanceof TargetMismatch) throw error;
      throw new TargetMismatch("Existing Access metadata could not be verified; stop.");
    }
    return "unauthenticated HTTP 403 and exact Access app/policy proof";
  }
  requireMatch(false,
    `Existing Nexus hostname did not return expected Access denial (HTTP ${status}); stop.`);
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
