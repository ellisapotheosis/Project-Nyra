import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import axios from 'axios';
import mammoth from 'mammoth';

// A tiny synthetic DOCX containing only a single test string, not business data.
const fixture = 'UEsDBBQAAAAAADu7mF26d6ScUwEAAFMBAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDw/eG1sIHZlcnNpb249IjEuMCI/PjxUeXBlcyB4bWxucz0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL3BhY2thZ2UvMjAwNi9jb250ZW50LXR5cGVzIj48RGVmYXVsdCBFeHRlbnNpb249InJlbHMiIENvbnRlbnRUeXBlPSJhcHBsaWNhdGlvbi92bmQub3BlbnhtbGZvcm1hdHMtcGFja2FnZS5yZWxhdGlvbnNoaXBzK3htbCIvPjxPdmVycmlkZSBQYXJ0TmFtZT0iL3dvcmQvZG9jdW1lbnQueG1sIiBDb250ZW50VHlwZT0iYXBwbGljYXRpb24vdm5kLm9wZW54bWxmb3JtYXRzLW9mZmljZWRvY3VtZW50LndvcmRwcm9jZXNzaW5nbWwuZG9jdW1lbnQubWFpbit4bWwiLz48L1R5cGVzPlBLAwQUAAAAAAA7u5hdXzOVUgcBAAAHAQAACwAAAF9yZWxzLy5yZWxzPD94bWwgdmVyc2lvbj0iMS4wIj8+PFJlbGF0aW9uc2hpcHMgeG1sbnM9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy9wYWNrYWdlLzIwMDYvcmVsYXRpb25zaGlwcyI+PFJlbGF0aW9uc2hpcCBJZD0icklkMSIgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSJ3b3JkL2RvY3VtZW50LnhtbCIvPjwvUmVsYXRpb25zaGlwcz5QSwMEFAAAAAAAO7uYXXzR57TGAAAAxgAAABEAAAB3b3JkL2RvY3VtZW50LnhtbDw/eG1sIHZlcnNpb249IjEuMCI/Pjx3OmRvY3VtZW50IHhtbG5zOnc9Imh0dHA6Ly9zY2hlbWFzLm9wZW54bWxmb3JtYXRzLm9yZy93b3JkcHJvY2Vzc2luZ21sLzIwMDYvbWFpbiI+PHc6Ym9keT48dzpwPjx3OnI+PHc6dD5TeW50aGV0aWMgY2FtcGFpZ24gZml4dHVyZSBvbmx5PC93OnQ+PC93OnI+PC93OnA+PC93OmJvZHk+PC93OmRvY3VtZW50PlBLAQIUAxQAAAAAADu7mF26d6ScUwEAAFMBAAATAAAAAAAAAAAAAACAAQAAAABbQ29udGVudF9UeXBlc10ueG1sUEsBAhQDFAAAAAAAO7uYXV8zlVIHAQAABwEAAAsAAAAAAAAAAAAAAIABhAEAAF9yZWxzLy5yZWxzUEsBAhQDFAAAAAAAO7uYXXzR57TGAAAAxgAAABEAAAAAAAAAAAAAAIABtAIAAHdvcmQvZG9jdW1lbnQueG1sUEsFBgAAAAADAAMAuQAAAKkDAAAAAA==';

test('Axios POST keeps CRM redirect handling fail-closed', async () => {
  let redirectHits = 0;
  const server = http.createServer((req, res) => {
    if (req.url === '/redirect') {
      res.writeHead(307, { location: '/sink' });
      res.end();
      return;
    }
    if (req.url === '/sink') redirectHits++;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ id: 'synthetic', header: req.headers['x-api-key'] }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const options = { headers: { 'x-api-key': 'synthetic-only' }, timeout: 5000, maxRedirects: 0, proxy: false };
    const response = await axios.post(`${base}/lead`, { synthetic: true }, options);
    assert.equal(response.data.id, 'synthetic');
    assert.equal(response.data.header, 'synthetic-only');
    await assert.rejects(axios.post(`${base}/redirect`, { synthetic: true }, options), error => error.response.status === 307);
    assert.equal(redirectHits, 0);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('Mammoth extracts text from a synthetic DOCX using the campaign parser API', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'nyra-docx-smoke-'));
  try {
    const path = join(dir, 'synthetic.docx');
    await writeFile(path, Buffer.from(fixture, 'base64'));
    const parsed = await mammoth.extractRawText({ path });
    assert.match(parsed.value, /Synthetic campaign fixture only/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
