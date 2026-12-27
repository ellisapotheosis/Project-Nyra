# Prior broker API relay sources

The exact previous API route implementations are archived here as non-runnable
text. They accepted unverified requests to configured providers and sometimes
returned mock success or records after an upstream failure. They are preserved
for future migration, not production use.

The replacement enforces the following boundary:

- No real or demo records unless their respective mode is explicitly enabled.
- Demo mode accepts only isolated sample reads and bounded illustrative
  arithmetic, with no provider credentials, network requests or writes.
- The staged owner-only GET /api/leads lane requires an explicit enable flag,
  exact owner UUID, private existing Supabase Kong and CRM container origins,
  a publishable/legacy anon key, a dedicated CRM key, and a bearer user JWT
  validated by the Auth service. It never trusts caller metadata or raw JWT
  decoding. The CRM response is reduced to known list fields, omitting
  rawPayload. Failures do not fall back to mock records.
- All campaign mutations, lead campaign changes, quote approval, other real
  routes and external delivery remain unavailable. A source test is not a real
  Supabase session, network, role or schema validation.

Reference: [Supabase getUser](https://supabase.com/docs/reference/javascript/auth-getuser)
and [Auth JWT validation](https://supabase.com/docs/guides/auth/jwts).
The existing repo's private service names come from the Oracle Compose
configuration, not observed live runtime. Before enabling the owner read
lane, validate the actual host identity, private network, authenticated session
and role, approved owner UUID, key types, CRM list field shape, no direct
public route, request denial and rollback using synthetic records. Implement and
verify the browser session flow separately. Never put real user IDs, tokens
or keys in Git. This change performs no host, auth, schema or routing operations.
