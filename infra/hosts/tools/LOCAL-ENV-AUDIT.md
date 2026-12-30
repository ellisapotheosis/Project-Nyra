# Role-local ignored env audit and exclusive install

This helper is source only: no Docker, networking, service startup, secret generation, credential migration, overwrite, or shell evaluation. Run it on the trusted host's **authoritative Git checkout**, as the owner. The repository paths and exact pilot roles are intentionally narrow; it does not create a general root/shared `.env` or activate a profile. Actual existing production/pilot state is authoritative. Never copy gateway administration credentials to a worker or copy native Codex OAuth credentials; use official Codex device sign-in and its separate protected authentication store.

Default read-only audit prints only existence, verified Git-ignore/untracked state, regular owner-only mode0600 and allowed field names. It validates names, not values/credentials/runtime. Absence is reported without creating anything. Source file names/secret values are not printed. The optional install validates literal assignments, required fields, rejects unknown/duplicates, blank/obvious placeholders, unsupported quoted/expanded values and insecure files. It supports only local DEV mode with reserved external fields blank, and copies exact approved bytes to a new exclusive 0600 destination. No overwrite or implicit fallback. If an I/O failure leaves an incomplete newly created file, don't use it: inspect locally and separately approve remediation. Use the original existing reviewed files/templates and no secret values in Git or chat. This is a syntax and integrity gate, not a claim credentials work or endpoints are safe.

From the exact local repository root on Oracle:
```bash
python3 infra/hosts/tools/local_env_audit.py --repo-root "$PWD" --role dev-gateway
python3 infra/hosts/tools/local_env_audit.py --repo-root "$PWD" --role dev-voice
python3 infra/hosts/tools/local_env_audit.py --repo-root "$PWD" --role nexus-plugin
```
On the actual worker host, audit its separate synthetic private pilot:
```bash
python3 infra/hosts/tools/local_env_audit.py --repo-root "$PWD" --role worker-private-pilot
```
Only if destination is absent, after independently reviewing an existing same-host private source file (absolute path, mode0600, single regular link, owner-controlled directory):
```bash
python3 infra/hosts/tools/local_env_audit.py --repo-root "$PWD" --role dev-gateway --apply --source /absolute/owner-only/reviewed-source.env
```
Substitute the **one exact role and its reviewed source**, never reuse credential files across roles. Targets correspond to existing templates: Oracle `.env.dev-gateway.local`, `.env.dev-voice.local`, `.env.nexus-plugin.local`; worker `.env.private-pilot.local`. Do not use the intentionally inactive worker pilot for private material until its independent host/network qualification. The helper will reject an authoritative checkout not matching `$PWD`, any tracked target, or a destination not confirmed Git-ignored. An existing root `.env` or other service config must not be touched or populated automatically.

Run synthetic tests:
```bash
cd infra/hosts/tools
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest -v test_local_env_audit.py
```
