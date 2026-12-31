import React from "react";
import { render, screen } from "@testing-library/react";
import LeadsPage from "@/app/(broker)/leads/page";
import { leads as demoLeads } from "@/lib/mock-data";
import { fetchPrivateCrmRead } from "@/lib/server/broker-access-policy";

const mockExecute = jest.fn().mockResolvedValue({ leads: [] });
let mockData: {leads: unknown[]; source: "crm" | "mock"};
jest.mock("@/lib/api", () => ({
  crmApi: { getLeads: () => mockExecute() },
  useApi: () => ({ data: mockData, error: null, isLoading: false, execute: mockExecute }),
}));
function metric(label: string) {
  return screen.getByText(label).closest("[data-slot=card]")?.textContent;
}

test("verified CRM USD amount is displayed in dollars; status is not a loan stage", async () => {
  const result = await fetchPrivateCrmRead(
    {kind:"owner", crmOrigin:"http://crm-api:4001", crmKey:"synthetic-fixture-key"},
    "/api/leads",
    jest.fn().mockResolvedValue({ok:true,json:async()=>[{
      id:"e19", firstName:"Synthetic", lastName:"Lead",
      loanAmount:{amountMicros:"450000000000",currencyCode:"USD"},status:"QUALIFIED",
    }]}) as unknown as typeof fetch
  );
  if (!result.ok) throw Error("fixture normalization failed");
  expect(result.data.leads[0]).toMatchObject({loanAmount:450000});
  mockData={...result.data, source:"crm"};
  render(<LeadsPage />);
  expect(screen.getByText(/General.*\$450,000.*Status: QUALIFIED/)).toBeInTheDocument();
  expect(metric("Qualified")).toContain("Unavailable");
  expect(metric("Average known loan size")).toContain("$450,000");
});

test("unknown and nonfinite amounts are not zero and do not distort the average", () => {
  mockData={source:"crm",leads:[
    {id:"e19",loanAmount:450000},
    {id:"e20",loanAmount:null},
    {id:"e21",loanAmount:NaN},
    {id:"e22",loanAmount:-1},
  ]};
  render(<LeadsPage />);
  expect(metric("Average known loan size")).toContain("$450,000");
  expect(metric("Average known loan size")).toContain("1 of 4");
  expect(screen.getAllByText(/General.*Amount unavailable/)).toHaveLength(3);
  expect(screen.queryByText(/General.*\$0/)).not.toBeInTheDocument();
});

test("no known loan amount makes average unavailable", () => {
  mockData={source:"crm",leads:[{id:"e19"}]};
  render(<LeadsPage />);
  expect(metric("Average known loan size")).toContain("Unavailable");
  expect(screen.getByText(/General.*Amount unavailable.*Stage unavailable/)).toBeInTheDocument();
});

test("an explicit zero is distinct from unknown", () => {
  mockData={source:"crm",leads:[{id:"e19",loanAmount:0}]};
  render(<LeadsPage />);
  expect(screen.getByText(/General.*\$0.*Stage unavailable/)).toBeInTheDocument();
  expect(metric("Average known loan size")).toContain("$0");
});

test("synthetic fixture amounts have the same USD contract and known stages", () => {
  expect(demoLeads.map(lead=>lead.loanAmount)).toEqual([450000,320000,510000]);
  mockData={source:"mock",leads:demoLeads};
  render(<LeadsPage />);
  expect(screen.getByText(/Refinance.*\$450,000.*Qualified/)).toBeInTheDocument();
  expect(metric("Qualified")).toBe("Qualified1");
  expect(metric("Average known loan size")).toContain("$426,667");
});
