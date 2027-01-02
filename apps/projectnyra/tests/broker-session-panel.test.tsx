import React from "react";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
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

function deferred<T>() {
  let resolve!: (value:T)=>void;
  let reject!: (reason:unknown)=>void;
  const promise=new Promise<T>((ok,fail)=>{resolve=ok;reject=fail;});
  return {promise,resolve,reject};
}
const session=(id:string)=>({user:{id},access_token:"synthetic-token"});
function fixture() {
  config.mockReturnValue({origin:"https://api.projectnyra.com",key:"fixture"});
  let listener:(event:string,value:unknown)=>void=()=>{};
  const unsubscribe=jest.fn();
  const signInWithPassword=jest.fn();
  const signOut=jest.fn();
  getClient.mockResolvedValue({auth:{onAuthStateChange:(callback:typeof listener)=>{
    listener=callback;return {data:{subscription:{unsubscribe}}};
  },signInWithPassword,signOut}});
  return {signInWithPassword,signOut,unsubscribe,emit:(event:string,value:unknown)=>act(()=>listener(event,value))};
}
async function beginSignIn() {
  fireEvent.change(await screen.findByLabelText("Operator email"),{target:{value:"synthetic@example.invalid"}});
  fireEvent.change(screen.getByLabelText("Password"),{target:{value:"fixture-not-a-real-password"}});
  fireEvent.click(screen.getByRole("button",{name:/^Sign in$/}));
}

test("revocation clears the established notice and credentials",async()=>{
  const f=fixture();
  f.signInWithPassword.mockResolvedValue({data:{session:session("owner-A")},error:null});
  render(<BrokerSessionPanel/>);
  await beginSignIn();
  await screen.findByText(/Session established in this tab/);
  f.emit("SIGNED_OUT",null);
  expect(screen.queryByText(/Session established in this tab/)).not.toBeInTheDocument();
  expect(screen.queryByRole("link",{name:"Open leads"})).not.toBeInTheDocument();
  expect(screen.getByLabelText("Operator email")).toHaveValue("");
  expect(screen.getByLabelText("Password")).toHaveValue("");
});

test("late sign-in response cannot restore a revoked session or success notice",async()=>{
  const f=fixture();
  const pending=deferred<unknown>();f.signInWithPassword.mockReturnValue(pending.promise);
  render(<BrokerSessionPanel/>);await beginSignIn();
  await waitFor(()=>expect(f.signInWithPassword).toHaveBeenCalledTimes(1));
  f.emit("SIGNED_OUT",null);
  await act(async()=>pending.resolve({data:{session:session("owner-A")},error:null}));
  expect(screen.queryByText("Session present in this tab")).not.toBeInTheDocument();
  expect(screen.queryByText(/Session established in this tab/)).not.toBeInTheDocument();
  expect(screen.queryByRole("link",{name:"Open leads"})).not.toBeInTheDocument();
  expect(screen.getByLabelText("Password")).toHaveValue("");
});

test("late failed sign-in cannot overwrite a newer observed session",async()=>{
  const f=fixture();
  const pending=deferred<unknown>();f.signInWithPassword.mockReturnValue(pending.promise);
  render(<BrokerSessionPanel/>);await beginSignIn();
  await waitFor(()=>expect(f.signInWithPassword).toHaveBeenCalledTimes(1));
  f.emit("SIGNED_IN",session("owner-B"));
  await act(async()=>pending.reject(Error("synthetic rejected request")));
  expect(screen.getByText("Session present in this tab")).toBeInTheDocument();
  expect(screen.queryByText(/Sign-in was not confirmed/)).not.toBeInTheDocument();
});

test("late sign-out response cannot hide a newer observed session",async()=>{
  const f=fixture();
  const pending=deferred<unknown>();f.signOut.mockReturnValue(pending.promise);
  render(<BrokerSessionPanel/>);await screen.findByLabelText("Operator email");
  f.emit("SIGNED_IN",session("owner-A"));
  fireEvent.click(screen.getByRole("button",{name:"Sign out"}));
  await waitFor(()=>expect(f.signOut).toHaveBeenCalledTimes(1));
  f.emit("SIGNED_IN",session("owner-B"));
  await act(async()=>pending.resolve({error:null}));
  expect(screen.getByText("Session present in this tab")).toBeInTheDocument();
  expect(screen.queryByText("Signed out of this tab.")).not.toBeInTheDocument();
});

test("own SDK auth events remain authoritative across ordinary sign-in and sign-out",async()=>{
  const f=fixture();
  const pendingIn=deferred<unknown>();f.signInWithPassword.mockReturnValue(pendingIn.promise);
  const pendingOut=deferred<unknown>();f.signOut.mockReturnValue(pendingOut.promise);
  render(<BrokerSessionPanel/>);await beginSignIn();
  await waitFor(()=>expect(f.signInWithPassword).toHaveBeenCalledTimes(1));
  f.emit("SIGNED_IN",session("owner-A"));
  await act(async()=>pendingIn.resolve({data:{session:session("owner-A")},error:null}));
  expect(screen.getByText("Session present in this tab")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Sign out"}));
  await waitFor(()=>expect(f.signOut).toHaveBeenCalledTimes(1));
  f.emit("SIGNED_OUT",null);
  await act(async()=>pendingOut.resolve({error:null}));
  expect(screen.getByLabelText("Password")).toHaveValue("");
  expect(screen.getByText("Signed out of this tab.")).toBeInTheDocument();
});

test("revocation while awaiting client acquisition prevents stale password submission",async()=>{
  const f=fixture();
  const pending=deferred<unknown>();
  render(<BrokerSessionPanel/>);await screen.findByLabelText("Operator email");
  getClient.mockReturnValueOnce(pending.promise);
  await beginSignIn();
  f.emit("SIGNED_OUT",null);
  await act(async()=>pending.resolve({auth:{signInWithPassword:f.signInWithPassword}}));
  expect(f.signInWithPassword).not.toHaveBeenCalled();
  expect(screen.queryByText(/Session established in this tab/)).not.toBeInTheDocument();
});

test("newly observed session while awaiting sign-out client prevents stale logout",async()=>{
  const f=fixture();
  const pending=deferred<unknown>();
  render(<BrokerSessionPanel/>);await screen.findByLabelText("Operator email");
  f.emit("SIGNED_IN",session("owner-A"));
  getClient.mockReturnValueOnce(pending.promise);
  fireEvent.click(screen.getByRole("button",{name:"Sign out"}));
  f.emit("SIGNED_IN",session("owner-B"));
  await act(async()=>pending.resolve({auth:{signOut:f.signOut}}));
  expect(f.signOut).not.toHaveBeenCalled();
  expect(screen.getByText("Session present in this tab")).toBeInTheDocument();
});

test("unmount while acquiring client prevents delayed login submission",async()=>{
  const f=fixture();
  const pending=deferred<unknown>();
  const view=render(<BrokerSessionPanel/>);await screen.findByLabelText("Operator email");
  getClient.mockReturnValueOnce(pending.promise);
  await beginSignIn();
  view.unmount();
  await act(async()=>pending.resolve({auth:{signInWithPassword:f.signInWithPassword}}));
  expect(f.signInWithPassword).not.toHaveBeenCalled();
  expect(f.unsubscribe).toHaveBeenCalledTimes(1);
});
