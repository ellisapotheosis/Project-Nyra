import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { BrokerSessionPanel } from "@/components/broker-session-panel";
import { brokerBrowserConfiguration, getBrokerBrowserClient } from "@/lib/broker-browser-session";
jest.mock("@/lib/broker-browser-session",()=>({
  brokerBrowserConfiguration:jest.fn(),getBrokerBrowserClient:jest.fn(),
}));

const config=brokerBrowserConfiguration as jest.Mock;
const getClient=getBrokerBrowserClient as jest.Mock;
beforeEach(()=>{jest.clearAllMocks();config.mockReturnValue(null);getClient.mockResolvedValue(null);});

test("disabled-by-default panel does not collect credentials or initialize a client",()=>{
  render(<BrokerSessionPanel/>);
  expect(screen.getByText("Operator sign-in is not enabled")).toBeInTheDocument();
  expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
  expect(getClient).not.toHaveBeenCalled();
});

test("explicitly configured fixture supports sign-in/sign-out without exposing credential or claiming authorization",async()=>{
  config.mockReturnValue({origin:"https://api.projectnyra.com",key:"fixture"});
  const unsubscribe=jest.fn();
  const signInWithPassword=jest.fn().mockResolvedValue({data:{session:{access_token:"synthetic-token"}},error:null});
  const signOut=jest.fn().mockResolvedValue({error:null});
  getClient.mockResolvedValue({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe}}}),signInWithPassword,signOut}});
  const view=render(<BrokerSessionPanel/>);
  const email=await screen.findByLabelText("Operator email");
  fireEvent.change(email,{target:{value:"synthetic@example.invalid"}});
  fireEvent.change(screen.getByLabelText("Password"),{target:{value:"fixture-not-a-real-password"}});
  fireEvent.click(screen.getByRole("button",{name:/^Sign in$/}));
  await screen.findByText("Session present in this tab");
  expect(signInWithPassword).toHaveBeenCalledWith({email:"synthetic@example.invalid",password:"fixture-not-a-real-password"});
  expect(screen.getByText(/not proof of broker authorization/)).toBeInTheDocument();
  expect(screen.queryByText("synthetic-token")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Sign out"}));
  await waitFor(()=>expect(screen.getByText("Signed out of this tab.")).toBeInTheDocument());
  expect(signOut).toHaveBeenCalledWith({scope:"local"});
  expect(screen.getByLabelText("Password")).toHaveValue("");
  view.unmount();expect(unsubscribe).toHaveBeenCalled();
});
