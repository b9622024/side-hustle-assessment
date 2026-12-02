"use client";
import { createClient } from "@supabase/supabase-js";
import { approvedCallback } from "../../../lib/mcp/bootstrap";
import { useState, type FormEvent } from "react";

type Details = { name: string; redirect: string; scope: string };
export default function Consent({authorizationId,url,publishableKey,clientId,callback}: {authorizationId:string;url:string;publishableKey:string;clientId:string;callback:string}) {
  const [client] = useState(() => createClient(url,publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}));
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [details,setDetails] = useState<Details|null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const result = await client.auth.signInWithPassword({email,password});
      setPassword("");
      if (result.error || !result.data.user || result.data.user.is_anonymous) throw new Error();
      const response = await client.auth.oauth.getAuthorizationDetails(authorizationId);
      const data = response.data;
      if (response.error || !data || !("authorization_id" in data) || data.client.id !== clientId || !approvedCallback(data.redirect_uri,callback)) throw new Error();
      setDetails({name:data.client.name ?? "星座副業報告查詢",redirect:data.redirect_uri,scope:data.scope ?? ""});
    } catch { setPassword(""); setError("登入或授權請求無效，請重新由 ChatGPT 開始連線。"); }
    finally { setBusy(false); }
  }
  async function decide(approve:boolean) {
    if (!details || busy) return;
    setBusy(true); setError("");
    try {
      const result = approve ? await client.auth.oauth.approveAuthorization(authorizationId,{skipBrowserRedirect:true}) : await client.auth.oauth.denyAuthorization(authorizationId,{skipBrowserRedirect:true});
      if(result.error || !result.data?.redirect_url) throw new Error();
      const target = new URL(result.data.redirect_url);
      const expected = new URL(details.redirect);
      if(target.protocol !== "https:" || target.origin !== expected.origin || target.pathname !== expected.pathname) throw new Error();
      window.location.assign(target.href);
    } catch {setError("無法完成授權，請重新由 ChatGPT 開始連線。");setBusy(false);}
  }
  return <main style={{maxWidth:480,margin:"40px auto",padding:24}}>
    <h1>星座副業報告查詢</h1>
    <p>僅限已授權教練，不提供一般會員註冊。</p>
    {!details ? <form onSubmit={login}>
      <label>教練 Email<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label>密碼<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <button disabled={busy} type="submit">登入並查看授權</button>
    </form> : <section><h2>確認授權</h2><p>應用程式：{details.name}</p><p>回呼網址：{details.redirect}</p><p>要求的範圍：{details.scope}</p><p>允許查詢完整教練版報告，包含客戶個人資料；不允許修改或刪除。</p><button disabled={busy} onClick={()=>decide(true)}>同意授權</button> <button disabled={busy} onClick={()=>decide(false)}>拒絕</button></section>}
    {error && <p role="alert">{error}</p>}
  </main>;
}
