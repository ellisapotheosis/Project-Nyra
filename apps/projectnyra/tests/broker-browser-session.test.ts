import { brokerBrowserConfiguration, brokerOwnerAuthorization, restrictedAuthFetch } from "@/lib/broker-browser-session";

const publishable="sb_publishable_fixture_unsigned";
const valid={ enabled:"true", origin:"https://api.projectnyra.com", key:publishable };
const jwt="fixtureheader.fixturepayload.fixturesignature";

test("browser sign-in is opt-in only on the exact owned Auth origin using a publishable or anon key", () => {
  expect(brokerBrowserConfiguration(valid)).toEqual({origin:valid.origin,key:publishable});
  for (const bad of [
    {...valid,enabled:"false"}, {...valid,origin:"http://api.projectnyra.com"},
    {...valid,origin:"https://api.projectnyra.com/other"}, {...valid,origin:"https://api.projectnyra.com.evil.invalid"},
    {...valid,key:"sb_secret_fixture_do_not_expose"}, {...valid,key:"not-an-anon-key"},
  ]) expect(brokerBrowserConfiguration(bad)).toBeNull();
});

test("only the exact same-origin GET leads route receives the in-memory bearer", async () => {
  const resolveToken=jest.fn().mockResolvedValue(jwt);
  for (const [url,method] of [
    ["/api/leads/fixture","GET"],["/api/leads?debug=1","GET"],["/api/leads","POST"],
    ["https://api.projectnyra.com/api/leads","GET"],["//external.invalid/api/leads","GET"],
    ["/api/campaigns","GET"],["/api/internal/openclaw/chat","POST"]
  ]) expect(await brokerOwnerAuthorization(url,method,resolveToken)).toBeNull();
  expect(resolveToken).not.toHaveBeenCalled();
  expect(await brokerOwnerAuthorization("/api/leads","GET",resolveToken)).toBe("Bearer "+jwt);
  expect(resolveToken).toHaveBeenCalledTimes(1);
  resolveToken.mockResolvedValueOnce("invalid token");
  expect(await brokerOwnerAuthorization("/api/leads","GET",resolveToken)).toBeNull();
  resolveToken.mockRejectedValueOnce(new Error("fixture"));
  expect(await brokerOwnerAuthorization("/api/leads","GET",resolveToken)).toBeNull();
});

test("SDK transport is restricted to private-project auth endpoints and refuses redirects", async () => {
  const fetcher=jest.fn().mockResolvedValue({ok:true});
  const transport=restrictedAuthFetch(fetcher);
  for (const path of ["https://external.invalid/auth/v1/token","https://api.projectnyra.com/rest/v1/customers","https://api.projectnyra.com/auth/v1/admin/users","https://api.projectnyra.com.evil.invalid/auth/v1/token"]) {
    await expect(transport(path)).rejects.toThrow(/not permitted/i);
  }
  expect(fetcher).not.toHaveBeenCalled();
  await transport("https://api.projectnyra.com/auth/v1/token?grant_type=password",{method:"POST"});
  expect(fetcher).toHaveBeenCalledWith("https://api.projectnyra.com/auth/v1/token?grant_type=password",expect.objectContaining({method:"POST",redirect:"error",cache:"no-store",credentials:"omit"}));
});
