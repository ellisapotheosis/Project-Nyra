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

export async function verifyAccessGate() {
  const response = await fetch(`https://${customDomain}/`, {
    headers: { Accept: "text/html" },
    redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(12000)
  });
  const verified = isAccessRedirect(response);
  const status = response.status;
  await response.body?.cancel();
  requireMatch(verified,
    `Existing Nexus custom hostname did not return the expected Cloudflare Access login redirect (HTTP ${status}); stop.`);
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
  await verifyAccessGate();
  console.log(`Existing Nexus project verified; custom-domain binding: ${result.attached ? "active" : "not attached"}; previous deployment: ${result.previous}. No settings were modified.`);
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
