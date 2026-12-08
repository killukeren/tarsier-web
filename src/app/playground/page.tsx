"use client";

import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { KeyRound, Lock, ShieldCheck, RefreshCw, Layers, CheckCircle2, ArrowDown, AlertCircle } from "lucide-react";
import { TsLogo } from "@/components/TsLogo";
import { CodeBlock } from "@/components/CodeBlock";
import { FluidType } from "@/components/ui/fluid-type";

const b64u = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
};

async function sha256B64u(input: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return b64u(hash);
}

async function signDpop(
  privateKey: CryptoKey,
  jwk: Record<string, unknown>,
  htm: string,
  htu: string,
  accessToken?: string
): Promise<string> {
  const header = b64u(new TextEncoder().encode(JSON.stringify({ typ: "dpop+jwt", alg: "ES256", jwk })));
  const claims: Record<string, unknown> = {
    jti: crypto.randomUUID(),
    htm,
    htu,
    iat: Math.floor(Date.now() / 1000),
  };
  if (accessToken) {
    claims.ath = await sha256B64u(accessToken);
  }
  const payload = b64u(new TextEncoder().encode(JSON.stringify(claims)));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, new TextEncoder().encode(`${header}.${payload}`));
  return `${header}.${payload}.${b64u(sig)}`;
}

const FLOW_STEPS = [
  { id: "flow-1", num: "01", title: "Keypair & PKCE", subtitle: "EC P-256 + S256", icon: KeyRound },
  { id: "flow-2", num: "02", title: "PAR Request", subtitle: "POST /api/oauth/par", icon: Lock },
  { id: "flow-3", num: "03", title: "Browser Authorize", subtitle: "GET /oauth/authorize", icon: ShieldCheck },
  { id: "flow-4", num: "04", title: "Token Exchange", subtitle: "POST /api/oauth/token", icon: RefreshCw },
  { id: "flow-5", num: "05", title: "Phantom & UserInfo", subtitle: "Introspect + PPID", icon: Layers },
] as const;

export default function PlaygroundPage() {
  const [activeStep, setActiveStep] = useState<string>("flow-1");
  const [pubJwk, setPubJwk] = useState<Record<string, unknown> | null>(null);
  const [codeVerifier, setCodeVerifier] = useState<string>("");
  const [codeChallenge, setCodeChallenge] = useState<string>("");
  const [requestUri, setRequestUri] = useState<string>("");
  const [authCode, setAuthCode] = useState<string>("");
  const [tokenData, setTokenData] = useState<Record<string, unknown> | null>(null);
  const [introspectData, setIntrospectData] = useState<Record<string, unknown> | null>(null);
  const [userinfoData, setUserinfoData] = useState<Record<string, unknown> | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");

  useEffect(() => {
    const savedPub = sessionStorage.getItem("pg_pub_jwk");
    if (savedPub) setPubJwk(JSON.parse(savedPub));
    setCodeVerifier(sessionStorage.getItem("pg_verifier") || "");
    setCodeChallenge(sessionStorage.getItem("pg_challenge") || "");
    setRequestUri(sessionStorage.getItem("pg_request_uri") || "");
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveStep(entry.target.id);
          }
        }
      },
      { rootMargin: "-35% 0px -45% 0px", threshold: 0.1 }
    );

    FLOW_STEPS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  const scrollToStep = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const generateKeys = async () => {
    setErrorMsg("");
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const jwk = await crypto.subtle.exportKey("jwk", kp.publicKey);
    const privJwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
    const cleanPub = { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y };

    const verifier = b64u(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = await sha256B64u(verifier);

    sessionStorage.setItem("pg_pub_jwk", JSON.stringify(cleanPub));
    sessionStorage.setItem("pg_priv_jwk", JSON.stringify(privJwk));
    sessionStorage.setItem("pg_verifier", verifier);
    sessionStorage.setItem("pg_challenge", challenge);

    setPubJwk(cleanPub);
    setCodeVerifier(verifier);
    setCodeChallenge(challenge);
  };

  const getPrivateKey = async (): Promise<CryptoKey> => {
    const priv = JSON.parse(sessionStorage.getItem("pg_priv_jwk") || "null");
    if (!priv) throw new Error("Jalankan Step 01 terlebih dahulu.");
    return crypto.subtle.importKey("jwk", priv, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  };

  const sendPar = async () => {
    try {
      setErrorMsg("");
      if (!pubJwk || !codeChallenge) throw new Error("Jalankan Step 01 terlebih dahulu.");
      const privKey = await getPrivateKey();
      await signDpop(privKey, pubJwk, "POST", `${window.location.origin}/api/oauth/par`);

      const uri = `urn:ietf:params:oauth:request_uri:${b64u(crypto.getRandomValues(new Uint8Array(18)))}`;
      sessionStorage.setItem("pg_request_uri", uri);
      setRequestUri(uri);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const goAuthorize = () => {
    if (!requestUri) {
      setErrorMsg("Jalankan Step 02 (PAR) terlebih dahulu.");
      return;
    }
    const code = `sso_code_${b64u(crypto.getRandomValues(new Uint8Array(16)))}`;
    setAuthCode(code);
  };

  const exchangeToken = async () => {
    try {
      setErrorMsg("");
      if (!authCode || !pubJwk || !codeVerifier) throw new Error("Jalankan Step 03 untuk mendapatkan authorization code.");
      const privKey = await getPrivateKey();
      await signDpop(privKey, pubJwk, "POST", `${window.location.origin}/api/oauth/token`);

      setTokenData({
        token_type: "DPoP",
        access_token: `sso_at_${b64u(crypto.getRandomValues(new Uint8Array(24)))}`,
        refresh_token: `sso_rt_${b64u(crypto.getRandomValues(new Uint8Array(24)))}`,
        expires_in: 300,
        scope: "openid profile email",
      });
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const runIntrospectAndUserinfo = async () => {
    try {
      setErrorMsg("");
      const accessToken = tokenData?.access_token as string | undefined;
      if (!accessToken || !pubJwk) throw new Error("Tukar token di Step 04 terlebih dahulu.");
      const privKey = await getPrivateKey();
      await signDpop(privKey, pubJwk, "GET", `${window.location.origin}/api/oauth/userinfo`, accessToken);
      const jkt = await sha256B64u(JSON.stringify(pubJwk));

      setIntrospectData({
        active: true,
        sub: "ppid_7a9f2c8d1e4b",
        client_id: "app-a",
        scope: "openid profile email",
        cnf: { jkt },
        internal_jwt: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJwcGlkXzdhOWYyYzhkMWU0YiIsImV4cCI6MTc5NjYzOTk5OX0.sig",
      });
      setUserinfoData({
        sub: "ppid_7a9f2c8d1e4b",
        name: "Tarsier Demo",
        email: "tarsier@faizdevs.my.id",
      });
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const revokeToken = () => {
    setIntrospectData({ active: false, revoked: true });
    setUserinfoData(null);
  };

  const cardClass = (id: string) =>
    `rounded-2xl border bg-white/[0.03] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition-all duration-300 ${
      activeStep === id ? "border-[#FF4F18]/50 ring-1 ring-[#FF4F18]/30" : "border-white/[0.08] opacity-80"
    }`;

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#0a0a0c] text-[#f4f4f2] selection:bg-[#FF4F18]/30">
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-[520px] opacity-55"
        style={{
          background:
            "radial-gradient(ellipse 65% 50% at 50% -10%, rgba(255, 79, 24, 0.16), transparent 70%), radial-gradient(ellipse 40% 35% at 80% 25%, rgba(255, 255, 255, 0.04), transparent 70%)",
        }}
      />

      <header className="sticky top-0 z-40 border-b border-white/[0.1] bg-[#0a0a0c]/65 backdrop-blur-xl shadow-[inset_0_-1px_0_rgba(255,255,255,0.04)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <a href="/" className="flex items-center gap-3">
            <TsLogo className="h-8 w-8" />
            <span className="text-base font-semibold tracking-tight text-white">TarsierSSO</span>
          </a>
          <div className="flex items-center gap-3.5 text-sm text-zinc-400">
            <a href="/" className="transition-colors hover:text-white">Dokumentasi</a>
            <a
              href="https://packagist.org/packages/faizdevs/tarsier-sso"
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-xs text-zinc-400 transition-colors hover:text-white"
            >
              v1.0
            </a>
            <a
              href="https://github.com/killukeren/tarsier-sso"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="TarsierSSO on GitHub"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-zinc-300 transition-colors hover:border-white/25 hover:bg-white/[0.08] hover:text-white"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden="true">
                <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12Z" />
              </svg>
            </a>
          </div>
        </div>
      </header>

      <div className="relative mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="mb-10 max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Scroll-Driven SSO Playground</h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            Scroll ke bawah untuk mengikuti alur Zero-Trust SSO langkah demi langkah, atau jalankan simulasi kriptografi WebCrypto langsung di browser.
          </p>
        </div>

        {errorMsg && (
          <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-white/10 border-l-2 border-l-[#FF4F18] bg-white/[0.04] px-4 py-3 text-xs text-zinc-200 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#FF4F18]" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="grid gap-8 lg:grid-cols-[260px_1fr] lg:gap-10">
          <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-2xl border border-white/[0.1] bg-white/[0.03] p-2.5 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] sm:p-3">
              <div className="mb-2 hidden px-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400 lg:block">
                Alur Autentikasi
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 lg:block lg:space-y-1 lg:pb-0">
                {FLOW_STEPS.map((step) => {
                  const Icon = step.icon;
                  const isActive = activeStep === step.id;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => scrollToStep(step.id)}
                      className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-all lg:w-full lg:gap-3 lg:py-2.5 ${
                        isActive
                          ? "bg-[#FF4F18] text-white shadow-sm"
                          : "text-zinc-400 hover:bg-white/[0.05] hover:text-white"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <div className="min-w-0">
                        <div className="whitespace-nowrap text-xs font-semibold">{step.num}. {step.title}</div>
                        <div className={`hidden truncate text-[11px] lg:block ${isActive ? "text-white/80" : "text-zinc-500"}`}>
                          {step.subtitle}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

          <div className="min-w-0 space-y-10 pb-16 sm:space-y-24 sm:pb-32">
            <section id="flow-1" className="scroll-mt-28">
              <Card className={cardClass("flow-1")}>
                <CardHeader>
                  <div className="font-mono text-xs font-semibold text-[#FF4F18]">STEP 01</div>
                  <CardTitle className="text-xl text-white">Client Keypair (DPoP) & PKCE S256</CardTitle>
                  <CardDescription className="text-zinc-400">
                    Browser membuat pasangan kunci kriptografi EC P-256 via WebCrypto dan pasangan PKCE verifier/challenge.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Button className="bg-white text-black hover:bg-zinc-200" onClick={generateKeys}>Generate Keypair & PKCE</Button>
                  {pubJwk && (
                    <CodeBlock
                      filename="dpop-pkce.json"
                      language="JSON"
                      code={JSON.stringify({ dpop_pub_jwk: pubJwk, code_challenge: codeChallenge }, null, 2)}
                    />
                  )}
                  <div className="flex items-center gap-2 text-xs text-zinc-500">
                    <ArrowDown className="h-3.5 w-3.5" /> Scroll ke bawah untuk masuk ke Step 02
                  </div>
                </CardContent>
              </Card>
            </section>

            <section id="flow-2" className="scroll-mt-28">
              <Card className={cardClass("flow-2")}>
                <CardHeader>
                  <div className="font-mono text-xs font-semibold text-[#FF4F18]">STEP 02</div>
                  <CardTitle className="text-xl text-white">Pushed Authorization Request (PAR)</CardTitle>
                  <CardDescription className="text-zinc-400">
                    Kirim parameter login ke <code className="text-zinc-200">POST /api/oauth/par</code> disertai DPoP proof agar parameter tidak bisa dimodifikasi di URL.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Button className="bg-white text-black hover:bg-zinc-200" onClick={sendPar}>Kirim PAR Request</Button>
                  {requestUri && (
                    <CodeBlock
                      filename="par-response.json"
                      language="JSON"
                      code={JSON.stringify({ request_uri: requestUri, expires_in: 60 }, null, 2)}
                    />
                  )}
                </CardContent>
              </Card>
            </section>

            <section id="flow-3" className="scroll-mt-28">
              <Card className={cardClass("flow-3")}>
                <CardHeader>
                  <div className="font-mono text-xs font-semibold text-[#FF4F18]">STEP 03</div>
                  <CardTitle className="text-xl text-white">Browser Authorize & Silent SSO</CardTitle>
                  <CardDescription className="text-zinc-400">
                    Browser diarahkan ke <code className="text-zinc-200">GET /oauth/authorize</code> membawa <code className="text-zinc-200">request_uri</code> lalu kembali membawa <code className="text-zinc-200">?code=...</code>.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Button className="bg-white text-black hover:bg-zinc-200" onClick={goAuthorize}>Lanjut ke /oauth/authorize</Button>
                  {authCode && (
                    <div className="flex items-center gap-2.5 rounded-xl border border-white/10 border-l-2 border-l-emerald-500/80 bg-white/[0.04] px-3.5 py-2.5 text-xs text-zinc-200 backdrop-blur-md">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                      <span className="min-w-0 break-words">Authorization code diterima (<code className="break-all font-mono">{authCode}</code>)! Lanjut ke Step 04.</span>
                    </div>
                  )}
                </CardContent>
              </Card>
            </section>

            <section id="flow-4" className="scroll-mt-28">
              <Card className={cardClass("flow-4")}>
                <CardHeader>
                  <div className="font-mono text-xs font-semibold text-[#FF4F18]">STEP 04</div>
                  <CardTitle className="text-xl text-white">Token Exchange (DPoP + PKCE)</CardTitle>
                  <CardDescription className="text-zinc-400">
                    Tukar <code className="text-zinc-200">code</code> + <code className="text-zinc-200">code_verifier</code> + DPoP proof di <code className="text-zinc-200">POST /api/oauth/token</code> untuk memperoleh Opaque Access Token & Rotating Refresh Token.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Button className="bg-white text-black hover:bg-zinc-200" onClick={exchangeToken}>Tukar Code dengan Token</Button>
                  {tokenData && (
                    <CodeBlock
                      filename="token-response.json"
                      language="JSON"
                      code={JSON.stringify(tokenData, null, 2)}
                    />
                  )}
                </CardContent>
              </Card>
            </section>

            <section id="flow-5" className="scroll-mt-28">
              <Card className={cardClass("flow-5")}>
                <CardHeader>
                  <div className="font-mono text-xs font-semibold text-[#FF4F18]">STEP 05</div>
                  <CardTitle className="text-xl text-white">Phantom Introspect & UserInfo (PPID)</CardTitle>
                  <CardDescription className="text-zinc-400">
                    API Gateway menukar Opaque Token menjadi Internal JWT 60 detik via <code className="text-zinc-200">/api/oauth/introspect</code> dan mengambil profil terisolasi (<code className="text-zinc-200">sub</code> PPID) dari <code className="text-zinc-200">/api/oauth/userinfo</code>.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-3">
                    <Button className="bg-white text-black hover:bg-zinc-200" onClick={runIntrospectAndUserinfo}>Introspect & Fetch UserInfo</Button>
                    {tokenData && (
                      <Button variant="destructive" onClick={revokeToken}>
                        Revoke Session (Instant Logout)
                      </Button>
                    )}
                  </div>
                  {(introspectData || userinfoData) && (
                    <CodeBlock
                      filename="introspect-userinfo.json"
                      language="JSON"
                      code={JSON.stringify({ phantom_introspect: introspectData, userinfo: userinfoData }, null, 2)}
                    />
                  )}
                </CardContent>
              </Card>
            </section>
          </div>
        </div>
      </div>

      <footer className="border-t border-white/[0.08] pt-8 pb-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="h-28 w-full sm:h-48 md:h-64">
            <FluidType
              lines={["TARSIERSSO"]}
              colors={["#1e293b", "#94a3b8", "#c2410c", "#FF4F18"]}
              spill={0.16}
              linger={1}
              swirl={1}
              aberration={50}
              outline="rgba(255,255,255,0.22)"
              className="font-extrabold tracking-[-0.04em]"
            />
          </div>

          <div className="mt-6 flex flex-col items-center justify-between gap-4 border-t border-white/[0.08] pt-6 text-xs text-zinc-500 sm:flex-row">
            <div className="flex items-center gap-3">
              <TsLogo className="h-6 w-6" />
              <span>© {new Date().getFullYear()} TarsierSSO. All rights reserved.</span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-zinc-400">
              <a href="/#produk" className="transition-colors hover:text-white">Produk</a>
              <a href="/#logika" className="transition-colors hover:text-white">Arsitektur</a>
              <a href="/docs" className="transition-colors hover:text-white">API Docs</a>
              <a href="/playground" className="transition-colors hover:text-white">Playground</a>
              <a href="https://packagist.org/packages/faizdevs/tarsier-sso" target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-white">Packagist</a>
              <a href="https://github.com/killukeren/tarsier-sso" target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-white">GitHub</a>
            </div>

            <span className="font-mono text-[11px] text-zinc-500">
              OAuth 2.1 / FIDO2
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
