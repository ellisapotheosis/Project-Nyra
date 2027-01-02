"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { KeyRound, ShieldCheck } from "lucide-react";
import { brokerBrowserConfiguration, getBrokerBrowserClient } from "@/lib/broker-browser-session";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function BrokerSessionPanel() {
  const [ready,setReady]=useState(false);
  const [signedIn,setSignedIn]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  // Observed SDK auth events supersede pending UI operation results. This
  // tracks display freshness only, never broker authorization or token validity.
  const mounted=useRef(false);
  const authVersion=useRef(0);
  const operation=useRef<symbol|null>(null);

  useEffect(()=>{
    let subscribed=true;
    mounted.current=true;
    let unsubscribe:(()=>void)|undefined;
    if(brokerBrowserConfiguration()) {
      void getBrokerBrowserClient().then(client=>{
        if(!subscribed||!client)return;
        const {data}=client.auth.onAuthStateChange((event,session)=>{
          if(!subscribed)return;
          authVersion.current++;
          setSignedIn(Boolean(session));
          setNotice(event==="SIGNED_OUT"&&!session?"Signed out of this tab.":"");
          if(!session)setPassword("");
          if(event==="SIGNED_OUT"&&!session)setEmail("");
        });
        unsubscribe=()=>data.subscription.unsubscribe();
        setReady(true);
      }).catch(()=>{
        if(subscribed)setReady(false);
      });
    }
    return ()=>{
      subscribed=false;
      mounted.current=false;
      authVersion.current++;
      operation.current=null;
      unsubscribe?.();
    };
  },[]);

  function beginOperation() {
    if(!mounted.current||operation.current!==null)return null;
    const id=Symbol();
    const version=authVersion.current;
    operation.current=id;
    setBusy(true);setNotice("");
    return {
      current:()=>mounted.current&&operation.current===id&&authVersion.current===version,
      finish:()=>{
        if(!mounted.current||operation.current!==id)return;
        operation.current=null;
        setPassword("");setBusy(false);
      },
    };
  }

  async function signIn(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!ready||!email.trim()||!password)return;
    const pending=beginOperation();
    if(!pending)return;
    try {
      const client=await getBrokerBrowserClient();
      if(!pending.current())return;
      if(!client)throw Error("unavailable");
      const {data,error}=await client.auth.signInWithPassword({email:email.trim(),password});
      if(!pending.current())return;
      if(error||!data.session)throw Error("not signed in");
      setSignedIn(true);
      setNotice("Session established in this tab. The server still checks owner access on every qualified lead-list request.");
    } catch {
      if(pending.current())setNotice("Sign-in was not confirmed. Verify the existing account and authorized Auth configuration.");
    } finally {
      pending.finish();
    }
  }
  async function signOut() {
    const pending=beginOperation();
    if(!pending)return;
    try {
      const client=await getBrokerBrowserClient();
      if(!pending.current())return;
      if(!client)throw Error("unavailable");
      const {error}=await client.auth.signOut({scope:"local"});
      if(!pending.current())return;
      if(error)throw Error("sign-out");
      setSignedIn(false);setEmail("");
      setNotice("Signed out of this tab.");
    } catch {
      if(pending.current())setNotice("Sign-out was not confirmed. Reload or close this tab to discard the memory-only session.");
    } finally {pending.finish();}
  }
  return (
    <Card aria-labelledby="broker-session-title" className="border-primary/25">
      <CardHeader>
        <CardTitle id="broker-session-title" className="flex items-center gap-2 text-lg"><KeyRound aria-hidden="true" className="size-5 text-primary"/> Broker session</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {!ready ? (
          <div role="status" className="rounded-xl border bg-muted/20 p-4 text-sm leading-relaxed">
            <p className="font-semibold">Operator sign-in is not enabled</p>
            <p className="mt-2 text-muted-foreground">The session UI stays unavailable until the self-hosted Supabase origin, publishable key and operator access are independently verified. No credentials are requested.</p>
          </div>
        ) : signedIn ? (
          <div className="space-y-3 rounded-xl border bg-primary/5 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck aria-hidden="true" className="size-4 text-primary"/> Session present in this tab</p>
            <p className="text-sm text-muted-foreground">This is not proof of broker authorization or active CRM integration. The server validates your owner identity for qualified reads.</p>
            <div className="flex flex-wrap gap-3">
              <Link className="rounded-md border px-3 py-2 text-sm" href="/leads">Open leads</Link>
              <Button type="button" variant="outline" onClick={()=>void signOut()} disabled={busy}>Sign out</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={signIn} className="max-w-sm space-y-3">
            <p className="text-sm text-muted-foreground">Use your existing operator account. No sign-up or social login is offered. The session is memory-only and cleared by a reload.</p>
            <label className="block text-sm font-medium" htmlFor="broker-email">Operator email</label>
            <Input id="broker-email" type="email" autoComplete="username" maxLength={254} required value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/>
            <label className="block text-sm font-medium" htmlFor="broker-password">Password</label>
            <Input id="broker-password" type="password" autoComplete="current-password" maxLength={1024} required value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/>
            <Button type="submit" disabled={busy||!email.trim()||!password}>{busy?"Signing in…":"Sign in"}</Button>
          </form>
        )}
        {notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      </CardContent>
    </Card>
  );
}
