"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { KeyRound, ShieldCheck } from "lucide-react";
import { brokerBrowserConfiguration, getBrokerBrowserClient } from "@/lib/broker-browser-session";
import { BrokerSessionOperations } from "@/lib/broker-session-operation";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function BrokerSessionPanel() {
  const [ready,setReady]=useState(false);
  const [signedIn,setSignedIn]=useState(false);
  const [busy,setBusy]=useState(false);
  const [blocked,setBlocked]=useState(false);
  const [notice,setNotice]=useState("");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [operations]=useState(()=>new BrokerSessionOperations());

  useEffect(()=>{
    let subscribed=true;
    operations.mount();
    let unsubscribe:(()=>void)|undefined;
    if(brokerBrowserConfiguration()) {
      void getBrokerBrowserClient().then(client=>{
        if(!subscribed||!client)return;
        const {data}=client.auth.onAuthStateChange((event,session)=>{
          if(!subscribed)return;
          const next=operations.observe(event,session);
          if(!next)return;
          setSignedIn(next.signedIn);
          if(next.notice!==undefined)setNotice(next.notice);
          if(next.clearPassword)setPassword("");
          if(next.clearEmail)setEmail("");
          setBusy(next.busy);setBlocked(next.blocked);
        });
        unsubscribe=()=>data.subscription.unsubscribe();
        setReady(true);
      }).catch(()=>{
        if(subscribed)setReady(false);
      });
    }
    return ()=>{
      subscribed=false;
      operations.unmount();
      unsubscribe?.();
    };
  },[operations]);

  async function signIn(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!ready||!email.trim()||!password)return;
    const id=operations.begin();
    if(!id)return;
    setBusy(true);setNotice("");
    try {
      const client=await getBrokerBrowserClient();
      if(!operations.current(id))return;
      if(!client)throw Error("unavailable");
      if(!operations.issue(id))return;
      const {data,error}=await client.auth.signInWithPassword({email:email.trim(),password});
      if(!operations.current(id))return;
      if(error||!data.session)throw Error("not signed in");
      if(!operations.result(id,data.session))throw Error("not signed in");
      setSignedIn(true);
      setNotice("Session established in this tab. The server still checks owner access on every qualified lead-list request.");
    } catch {
      if(operations.current(id))setNotice("Sign-in was not confirmed. Verify the existing account and authorized Auth configuration.");
    } finally {
      if(operations.finish(id)){setPassword("");setBusy(false);setBlocked(false);}
    }
  }
  async function signOut() {
    const id=operations.begin();
    if(!id)return;
    setBusy(true);setNotice("");
    try {
      const client=await getBrokerBrowserClient();
      if(!operations.current(id))return;
      if(!client)throw Error("unavailable");
      if(!operations.issue(id))return;
      const {error}=await client.auth.signOut({scope:"local"});
      if(!operations.current(id))return;
      if(error)throw Error("sign-out");
      if(!operations.result(id,null))return;
      setSignedIn(false);setEmail("");
      setNotice("Signed out of this tab.");
    } catch {
      if(operations.current(id))setNotice("Sign-out was not confirmed. Reload or close this tab to discard the memory-only session.");
    } finally {
      if(operations.finish(id)){setPassword("");setBusy(false);setBlocked(false);}
    }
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
            <Button type="submit" disabled={busy||!email.trim()||!password}>{blocked?"Request pending…":busy?"Signing in…":"Sign in"}</Button>
          </form>
        )}
        {notice&&<p role="status" className="text-sm text-muted-foreground">{notice}</p>}
        {blocked&&<p role="status" className="text-sm text-muted-foreground">An earlier authentication request is still pending. Reload or close this memory-only tab before retrying if it does not finish.</p>}
      </CardContent>
    </Card>
  );
}
