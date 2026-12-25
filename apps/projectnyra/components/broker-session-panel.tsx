"use client";
import { useEffect, useState, type FormEvent } from "react";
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
  useEffect(()=>{
    let mounted=true;
    let unsubscribe:(()=>void)|undefined;
    if(brokerBrowserConfiguration()) {
      void getBrokerBrowserClient().then(client=>{
        if(!mounted)return;
        setReady(Boolean(client));
        if(client) {
          const {data}=client.auth.onAuthStateChange((_event,session)=>{if(mounted)setSignedIn(Boolean(session));});
          unsubscribe=()=>data.subscription.unsubscribe();
        }
      });
    }
    return ()=>{mounted=false;unsubscribe?.();};
  },[]);

  async function signIn(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!ready||busy||!email.trim()||!password)return;
    setBusy(true);setNotice("");
    try {
      const client=await getBrokerBrowserClient();
      if(!client)throw Error("unavailable");
      const {data,error}=await client.auth.signInWithPassword({email:email.trim(),password});
      if(error||!data.session)throw Error("not signed in");
      setSignedIn(true);
      setNotice("Session established in this tab. The server still checks owner access on every qualified lead-list request.");
    } catch {
      setNotice("Sign-in was not confirmed. Verify the existing account and authorized Auth configuration.");
    } finally {
      setPassword("");setBusy(false);
    }
  }
  async function signOut() {
    if(busy)return;
    setBusy(true);setNotice("");
    try {
      const client=await getBrokerBrowserClient();
      if(!client)throw Error("unavailable");
      const {error}=await client.auth.signOut({scope:"local"});
      if(error)throw Error("sign-out");
      setSignedIn(false);setEmail("");setPassword("");
      setNotice("Signed out of this tab.");
    } catch {
      setNotice("Sign-out was not confirmed. Reload or close this tab to discard the memory-only session.");
    } finally {setBusy(false);}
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
