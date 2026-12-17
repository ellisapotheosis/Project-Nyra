// Verify repository-relative links in the maintained entry-point documents.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const defaultFiles = ['README.md', 'apps/README.md', 'docs/README.md', 'infra/hosts/README.md', 'SECURITY.md'];
const files = process.argv.length > 2 ? process.argv.slice(2) : defaultFiles;
let failures = 0;
for (const file of files) {
  const markdown = readFileSync(file, 'utf8').replace(/^\s*```[^\n]*\n[\s\S]*?^\s*```[^\n]*$/gm, '');
  for (const [, link] of markdown.matchAll(/\]\(([^\s)#]+)(?:#[^)]*)?\)/g)) {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(link)) continue;
    try {
      const target = decodeURIComponent(link);
      const path = target.startsWith('/') ? resolve('.', `.${target}`) : resolve(dirname(file), target);
      if (existsSync(path)) continue;
    } catch {
      // Invalid percent encoding is also a broken link.
    }
    console.error(`${file}: broken local link ${link}`);
    failures++;
  }
}
if (failures) process.exitCode = 1;
else console.log(`Checked local links in ${files.length} entry-point documents.`);
