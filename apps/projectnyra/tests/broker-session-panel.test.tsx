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
  const signInWithPassword=jest.fn().mockResolvedValue({data:{session:{user:{id:"owner-A"},access_token:"synthetic-token"}},error:null});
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

test("own SDK auth events remain authoritative even if their operation results conflict",async()=>{
  const f=fixture();
  const pendingIn=deferred<unknown>();f.signInWithPassword.mockReturnValue(pendingIn.promise);
  const pendingOut=deferred<unknown>();f.signOut.mockReturnValue(pendingOut.promise);
  render(<BrokerSessionPanel/>);await beginSignIn();
  await waitFor(()=>expect(f.signInWithPassword).toHaveBeenCalledTimes(1));
  f.emit("SIGNED_IN",session("owner-A"));
  await act(async()=>pendingIn.resolve({data:{session:null},error:Error("conflicting synthetic sign-in result")}));
  expect(screen.queryByText(/Sign-in was not confirmed/)).not.toBeInTheDocument();
  expect(screen.getByText("Session present in this tab")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Sign out"}));
  await waitFor(()=>expect(f.signOut).toHaveBeenCalledTimes(1));
  f.emit("SIGNED_OUT",null);
  await act(async()=>pendingOut.resolve({error:Error("conflicting synthetic sign-out result")}));
  expect(screen.getByLabelText("Password")).toHaveValue("");
  expect(screen.getByText("Signed out of this tab.")).toBeInTheDocument();
  expect(screen.queryByText(/Sign-out was not confirmed/)).not.toBeInTheDocument();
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

test("signed-out event itself clears still-entered credentials before any SDK call",async()=>{
  const f=fixture();render(<BrokerSessionPanel/>);
  const email=await screen.findByLabelText("Operator email");
  const password=screen.getByLabelText("Password");
  fireEvent.change(email,{target:{value:"synthetic@example.invalid"}});
  fireEvent.change(password,{target:{value:"still-entered-synthetic-password"}});
  expect(password).toHaveValue("still-entered-synthetic-password");
  f.emit("SIGNED_OUT",null);
  expect(password).toHaveValue("");
  expect(email).toHaveValue("");
  expect(f.signInWithPassword).not.toHaveBeenCalled();
});

test("delayed null INITIAL_SESSION preserves entered password and pending login",async()=>{
  const f=fixture();const pending=deferred<unknown>();f.signInWithPassword.mockReturnValue(pending.promise);
  render(<BrokerSessionPanel/>);
  const email=await screen.findByLabelText("Operator email");
  const password=screen.getByLabelText("Password");
  fireEvent.change(email,{target:{value:"synthetic@example.invalid"}});
  fireEvent.change(password,{target:{value:"still-entered-synthetic-password"}});
  f.emit("INITIAL_SESSION",null);
  expect(password).toHaveValue("still-entered-synthetic-password");
  fireEvent.click(screen.getByRole("button",{name:/^Sign in$/}));
  await waitFor(()=>expect(f.signInWithPassword).toHaveBeenCalledTimes(1));
  await act(async()=>pending.resolve({data:{session:session("owner-A")},error:null}));
  expect(screen.getByText("Session present in this tab")).toBeInTheDocument();
});

test("null bootstrap arriving only after login has started does not discard result",async()=>{
  const f=fixture();const pending=deferred<unknown>();f.signInWithPassword.mockReturnValue(pending.promise);
  render(<BrokerSessionPanel/>);await beginSignIn();
  await waitFor(()=>expect(f.signInWithPassword).toHaveBeenCalledTimes(1));
  f.emit("INITIAL_SESSION",null);
  expect(screen.getByLabelText("Password")).toHaveValue("fixture-not-a-real-password");
  await act(async()=>pending.resolve({data:{session:session("owner-A")},error:null}));
  expect(screen.getByText("Session present in this tab")).toBeInTheDocument();
  expect(screen.getByText(/Session established in this tab/)).toBeInTheDocument();
});

test("late INITIAL_SESSION cannot restore session after later signed-out event",async()=>{
  const f=fixture();render(<BrokerSessionPanel/>);await screen.findByLabelText("Operator email");
  f.emit("SIGNED_IN",session("owner-A"));f.emit("SIGNED_OUT",null);
  f.emit("INITIAL_SESSION",session("owner-A"));
  expect(screen.queryByText("Session present in this tab")).not.toBeInTheDocument();
  expect(screen.getByText("Signed out of this tab.")).toBeInTheDocument();
});

test("same-identity TOKEN_REFRESHED leaves pending sign-out failure visible",async()=>{
  const f=fixture();const pending=deferred<unknown>();f.signOut.mockReturnValue(pending.promise);
  render(<BrokerSessionPanel/>);await screen.findByLabelText("Operator email");
  f.emit("SIGNED_IN",session("owner-A"));
  fireEvent.click(screen.getByRole("button",{name:"Sign out"}));
  await waitFor(()=>expect(f.signOut).toHaveBeenCalledTimes(1));
  f.emit("TOKEN_REFRESHED",session("owner-A"));
  await act(async()=>pending.resolve({error:Error("synthetic sign-out failure")}));
  expect(screen.getByText(/Sign-out was not confirmed/)).toBeInTheDocument();
  expect(screen.getByRole("button",{name:"Sign out"})).toBeEnabled();
});

test("revoked pre-invocation owner releases UI without awaiting earlier client promise",async()=>{
  const f=fixture();const first=deferred<unknown>();
  render(<BrokerSessionPanel/>);await screen.findByLabelText("Operator email");
  getClient.mockReturnValueOnce(first.promise);await beginSignIn();
  f.emit("SIGNED_OUT",null);
  expect(screen.getByLabelText("Password")).toBeEnabled();
  f.signInWithPassword.mockResolvedValue({data:{session:session("owner-B")},error:null});
  await beginSignIn();await screen.findByText("Session present in this tab");
  await act(async()=>first.resolve({auth:{signInWithPassword:f.signInWithPassword}}));
  expect(f.signInWithPassword).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Session present in this tab")).toBeInTheDocument();
});

test("superseded already-issued request has truthful recovery guidance and cannot overlap a new mutation",async()=>{
  const f=fixture();const pending=deferred<unknown>();f.signInWithPassword.mockReturnValue(pending.promise);
  render(<BrokerSessionPanel/>);await beginSignIn();
  await waitFor(()=>expect(f.signInWithPassword).toHaveBeenCalledTimes(1));
  f.emit("SIGNED_OUT",null);
  expect(screen.getByText(/An earlier authentication request is still pending/)).toBeInTheDocument();
  expect(screen.getByRole("button",{name:"Request pending…"})).toBeDisabled();
  expect(screen.getByLabelText("Password")).toBeDisabled();
  const form=screen.getByLabelText("Password").closest("form");
  expect(form).not.toBeNull();
  fireEvent.submit(form!);
  expect(f.signInWithPassword).toHaveBeenCalledTimes(1);
  await act(async()=>pending.resolve({data:{session:session("owner-A")},error:null}));
  expect(screen.getByLabelText("Password")).toBeEnabled();
  expect(screen.queryByText(/An earlier authentication request is still pending/)).not.toBeInTheDocument();
  expect(screen.queryByText("Session present in this tab")).not.toBeInTheDocument();
});

test("changed-identity TOKEN_REFRESHED is not a routine same-owner refresh",async()=>{
  const f=fixture();const pending=deferred<unknown>();f.signOut.mockReturnValue(pending.promise);
  render(<BrokerSessionPanel/>);await screen.findByLabelText("Operator email");
  f.emit("SIGNED_IN",session("owner-A"));
  fireEvent.click(screen.getByRole("button",{name:"Sign out"}));
  await waitFor(()=>expect(f.signOut).toHaveBeenCalledTimes(1));
  f.emit("TOKEN_REFRESHED",session("owner-B"));
  await act(async()=>pending.resolve({error:null}));
  expect(screen.getByText("Session present in this tab")).toBeInTheDocument();
});

test("new signed-in identity first observed during bootstrap invalidates unissued login",async()=>{
  const f=fixture();const pending=deferred<unknown>();
  render(<BrokerSessionPanel/>);await screen.findByLabelText("Operator email");
  getClient.mockReturnValueOnce(pending.promise);await beginSignIn();
  f.emit("INITIAL_SESSION",session("owner-B"));
  expect(screen.getByText("Session present in this tab")).toBeInTheDocument();
  expect(screen.getByRole("button",{name:"Sign out"})).toBeEnabled();
  await act(async()=>pending.resolve({auth:{signInWithPassword:f.signInWithPassword}}));
  expect(f.signInWithPassword).not.toHaveBeenCalled();
  expect(screen.getByText("Session present in this tab")).toBeInTheDocument();
});
