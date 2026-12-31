import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import PipelinePage from "@/app/(broker)/crm/pipeline/page";
import LoginPage from "@/app/(public)/login/page";
import CrmLayout from "@/app/(broker)/crm/layout";
import { summarizeVerifiedPipeline } from "@/lib/broker-pipeline";
import { crmApi } from "@/lib/api/crm";
import { brokerBrowserConfiguration, getBrokerBrowserClient } from "@/lib/broker-browser-session";
jest.mock("@/lib/api/crm",()=>({crmApi:{getLeads:jest.fn()}}));
jest.mock("@/lib/broker-browser-session",()=>({brokerBrowserConfiguration:jest.fn(),getBrokerBrowserClient:jest.fn()}));
const getLeads=crmApi.getLeads as jest.Mock;
beforeEach(()=>{jest.clearAllMocks();(brokerBrowserConfiguration as jest.Mock).mockReturnValue(null);});

test("login uses the existing disabled-by-default session panel",()=>{
  render(<LoginPage/>);
  expect(screen.getByRole("heading",{name:/Enter the command deck/})).toBeInTheDocument();
  expect(screen.getByText("Operator sign-in is not enabled")).toBeInTheDocument();
  expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
  expect(getBrokerBrowserClient).not.toHaveBeenCalled();
});

test("CRM nested layout links to the system of record",()=>{
  render(<CrmLayout><p>Fixture overview</p></CrmLayout>);
  expect(screen.getByRole("link",{name:"Open Twenty CRM"})).toHaveAttribute("href","https://twenty.projectnyra.com");
  expect(screen.getByRole("link",{name:"Pipeline"})).toHaveAttribute("href","/crm/pipeline");
});

test("pipeline does not contact an API until requested and never displays mock as verified",async()=>{
  getLeads.mockResolvedValue({source:"mock",leads:[{id:"fixture",status:"ACTIVE"}]});
  render(<PipelinePage/>);
  expect(getLeads).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Load verified status counts"}));
  expect(await screen.findByText(/Verified CRM status is unavailable/)).toBeInTheDocument();
  expect(screen.queryByText("ACTIVE")).not.toBeInTheDocument();
  expect(screen.queryByText("Reported leads")).not.toBeInTheDocument();
});

test("verified read shows only a status breakdown, no fabricated loan metrics or mutation",async()=>{
  getLeads.mockResolvedValue({source:"crm",leads:[{id:"fixture1",status:"OPEN",firstName:"Synthetic"},{id:"fixture2"}]});
  render(<PipelinePage/>);
  fireEvent.click(screen.getByRole("button",{name:"Load verified status counts"}));
  expect(await screen.findByText("Reported leads")).toBeInTheDocument();
  expect(screen.getByText("OPEN")).toBeInTheDocument();
  expect(screen.getByText("Not reported")).toBeInTheDocument();
  expect(screen.queryByText("Synthetic")).not.toBeInTheDocument();
  expect(screen.queryByText("$24.5M")).not.toBeInTheDocument();
  expect(getLeads).toHaveBeenCalledTimes(1);
});

test("failed read stays unavailable",async()=>{
  getLeads.mockRejectedValue(new Error("Synthetic unauthorized"));
  render(<PipelinePage/>);
  fireEvent.click(screen.getByRole("button",{name:"Load verified status counts"}));
  expect(await screen.findByText(/Verified CRM status is unavailable/)).toBeInTheDocument();
  expect(screen.queryByText("Reported leads")).not.toBeInTheDocument();
});

test("duplicate or malformed verified rows fail closed instead of inflating counts",()=>{
  expect(summarizeVerifiedPipeline({source:"crm",leads:[{id:"x"},{id:"x"}]})).toBeNull();
  expect(summarizeVerifiedPipeline({source:"crm",leads:[{}]})).toBeNull();
  expect(summarizeVerifiedPipeline({source:"crm",leads:[]})).toEqual({total:0,statuses:[]});
});
