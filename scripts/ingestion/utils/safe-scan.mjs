// Node 24 built-in glob avoids a third-party glob dependency and never expands
// the source directory itself as a pattern. The ingestion operator must still
// select an approved public-content source; this is not a DLP classifier.
import { glob, lstat, realpath } from "node:fs/promises";
import { resolve, relative, sep, isAbsolute, win32 } from "node:path";

const BLOCKED_DIRS = new Set([
  "node_modules", ".git", ".next", "dist", "build", "__tests__", ".ssh", ".aws",
  ".azure", ".config", ".codex", ".agents", ".agent", "secrets", "credentials", "private",
  "_archive", "archive",
]);
const BLOCKED_PATTERNS = [...BLOCKED_DIRS].flatMap(name=>[`**/${name}`,`**/${name}/**`])
  .concat(["**/.env*", "**/*.pem", "**/*.key", "**/*.p12", "**/*.pfx", "**/credentials.*", "**/secrets.*", "**/*.test.*", "**/*.spec.*"]);

function patterns(input) {
  if(!Array.isArray(input)||input.length>128)throw new Error("Invalid relative glob pattern list.");
  for(const value of input) {
    if(typeof value!=="string" || !value || value.length>512 || isAbsolute(value)||win32.isAbsolute(value)
      || value.startsWith("!") || /[{}\\:\0]/.test(value) || value.split("/").includes(".."))
      throw new Error("Use bounded relative glob patterns without negation, braces, or path traversal.");
  }
  return input;
}
function within(root,candidate) {
  const rel=relative(root,candidate);
  return rel!=="" && rel!==".." && !rel.startsWith(".."+sep) && !isAbsolute(rel);
}
function blocked(relativePath) {
  const components=relativePath.split(/[\\/]/).map(x=>x.toLowerCase());
  return components.some(name=>BLOCKED_DIRS.has(name)||name.startsWith(".env")
    || /\.(pem|key|p12|pfx)$/.test(name) || /^(credentials|secrets)\./.test(name)
    || /\.(test|spec)\./.test(name));
}

/**
 * Enumerate metadata of regular, non-symlink files inside an explicit source.
 * Does not read/copy contents. A hostile concurrent filesystem still needs a
 * separate isolation boundary at ingestion time.
 * @param {string} baseDir
 * @param {string[]} includePatterns
 * @param {string[]} excludePatterns
 * @returns {Promise<string[]>}
 */
export async function scanSafeFiles(baseDir,includePatterns,excludePatterns) {
  const include=patterns(includePatterns);
  const exclude=[...patterns(excludePatterns),...BLOCKED_PATTERNS];
  const stat=await lstat(baseDir);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw new Error("Select an actual source directory.");
  const root=await realpath(baseDir);
  const found=new Set();
  for(const pattern of include) {
    for await (const entry of glob(pattern,{cwd:root,exclude})) {
      const candidate=resolve(root,entry);
      if(!within(root,candidate)||blocked(relative(root,candidate)))continue;
      try {
        const info=await lstat(candidate);
        if(!info.isFile()||info.isSymbolicLink())continue;
        const canonical=await realpath(candidate);
        if(!within(root,canonical)||relative(candidate,canonical)!=="")continue;
        found.add(candidate);
      } catch (error) {
        // A file can disappear during a walk; permission/other errors should
        // not masquerade as a successful complete scan.
        if(error?.code==="ENOENT")continue;
        throw error;
      }
    }
  }
  return [...found].sort();
}
