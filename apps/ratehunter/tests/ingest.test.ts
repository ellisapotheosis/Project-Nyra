import { POST } from "@/app/api/leads/ingest/route";

const fetchMock = jest.fn();
global.fetch = fetchMock;
const vars = ["NYRA_LEAD_INTAKE_ENABLED", "LEAD_CAPTURE_API_URL", "NYRA_LEAD_CAPTURE_API_KEY"] as const;
const previous = Object.fromEntries(vars.map((name) => [name, process.env[name]]));
const payload = {
  firstName: "Synthetic",
  lastName: "Example",
  email: "synthetic@example.com",
  phone: "+12025550123",
  source: "RATEHUNTER_LANDING",
  consent: true,
  consentTimestamp: "2026-12-24T12:00:00.000Z",
};
const request = (data: unknown) =>
  new Request("http://localhost/api/leads/ingest", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify(data),
  });

beforeEach(() => {
  fetchMock.mockReset();
  process.env.NYRA_LEAD_INTAKE_ENABLED = "true";
  process.env.LEAD_CAPTURE_API_URL = "https://capture.projectnyra.com/api/leads";
  process.env.NYRA_LEAD_CAPTURE_API_KEY = "synthetic-test-key-only";
});
afterAll(() => {
  for (const name of vars) {
    if (previous[name] === undefined) delete process.env[name];
    else process.env[name] = previous[name];
  }
});

test("does not forward borrower details until explicitly enabled", async () => {
  delete process.env.NYRA_LEAD_INTAKE_ENABLED;
  expect((await POST(request(payload))).status).toBe(503);
  expect(fetchMock).not.toHaveBeenCalled();
});

test.each([undefined, false, "true", 1])("rejects absent or non-affirmative consent (%s)", async (consent) => {
  expect((await POST(request({...payload, consent}))).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});
test("rejects missing consent timestamp", async () => {
  expect((await POST(request({...payload, consentTimestamp: undefined}))).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});
test("rejects unrecognized personal data and invalid contact", async () => {
  expect((await POST(request({...payload, email: "bad", ssn: "not-real"}))).status).toBe(400);
  expect(fetchMock).not.toHaveBeenCalled();
});
test.each(["", "http://capture.projectnyra.com/api/leads", "https://capture.projectnyra.com/api/leads?x=1"])("rejects missing or unsafe destination", async (url) => {
  process.env.LEAD_CAPTURE_API_URL = url;
  expect((await POST(request(payload))).status).toBe(503);
  expect(fetchMock).not.toHaveBeenCalled();
});
test("rejects unconfigured upstream authorization", async () => {
  delete process.env.NYRA_LEAD_CAPTURE_API_KEY;
  expect((await POST(request(payload))).status).toBe(503);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("forwards only validated, explicitly consented data to the configured destination", async () => {
  fetchMock.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ success: true, leadId: "synthetic-id", internal: "not returned" }),
  });
  const response = await POST(request(payload));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ success: true });
  expect(fetchMock).toHaveBeenCalledWith(
    "https://capture.projectnyra.com/api/leads",
    expect.objectContaining({
      method: "POST",
      headers: {"Content-Type": "application/json", "x-api-key": "synthetic-test-key-only"},
      redirect: "error",
      body: JSON.stringify(payload),
      signal: expect.anything(),
    })
  );
});
test("does not expose upstream response or claim success on rejection", async () => {
  fetchMock.mockResolvedValueOnce({
    ok: false, status: 400, text: async () => "PRIVATE upstream diagnostic",
  });
  const response = await POST(request(payload));
  expect(response.status).toBe(502);
  expect(await response.json()).toEqual({ success: false, error: "Lead intake unavailable. Please contact Ellis directly." });
});
test("does not treat an ambiguous upstream acknowledgement as success", async () => {
  fetchMock.mockResolvedValueOnce({ok: true, json: async () => ({})});
  expect((await POST(request(payload))).status).toBe(502);
});
