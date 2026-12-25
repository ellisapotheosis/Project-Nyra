import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import CampaignBuilder from "@/app/(broker)/campaigns/builder/[id]/page";
import LeadProfilePage from "@/app/(broker)/leads/[id]/page";
import { Badge } from "@/components/ui/badge";

const mockParams = { id: "test-id" };
const mockGetCampaign = jest.fn().mockResolvedValue({
  name: "Synthetic Campaign",
  loanPurpose: "PURCHASE",
  steps: [],
});
const mockGetLead = jest.fn();
const mockGetConversation = jest.fn();

jest.mock("next/navigation", () => ({
  useParams: () => mockParams,
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock("@/lib/api", () => ({
  campaignApi: {
    getCampaign: (...args: unknown[]) => mockGetCampaign(...args),
    createCampaign: jest.fn(),
    updateCampaign: jest.fn(),
    deleteCampaign: jest.fn(),
  },
  crmApi: {
    getLead: (...args: unknown[]) => mockGetLead(...args),
    getLeadConversation: (...args: unknown[]) => mockGetConversation(...args),
  },
  useApi: (execute: (...args: unknown[]) => unknown) => ({
    execute,
    data: null,
    isLoading: false,
    error: null,
  }),
}));

test("campaign builder loads the dynamic ID using App Router parameters", async () => {
  render(<CampaignBuilder />);
  await waitFor(() =>
    expect(mockGetCampaign).toHaveBeenCalledWith("test-id")
  );
  expect(await screen.findByDisplayValue("Synthetic Campaign")).toBeInTheDocument();
});

test("lead profile loads both resources for the dynamic route ID", () => {
  render(<LeadProfilePage />);
  expect(mockGetLead).toHaveBeenCalledWith("test-id");
  expect(mockGetConversation).toHaveBeenCalledWith("test-id");
});

test("badge renders a span or slots an accessible child element", () => {
  render(
    <>
      <Badge>Direct badge</Badge>
      <Badge asChild variant="outline">
        <a href="/campaigns">Linked badge</a>
      </Badge>
    </>
  );
  expect(screen.getByText("Direct badge").tagName).toBe("SPAN");
  expect(screen.getByRole("link", { name: "Linked badge" })).toHaveAttribute(
    "data-variant",
    "outline"
  );
});
