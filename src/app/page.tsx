"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { TsLogo } from "@/components/TsLogo";
import { CodeBlock } from "@/components/CodeBlock";
import { FluidType } from "@/components/ui/fluid-type";
import {
  KeyRound,
  Lock,
  RefreshCw,
  Activity,
  CheckCircle2,
  Layers,
  ArrowRight,
  Menu,
  X,
} from "lucide-react";

type LogicTab = "auth" | "race" | "phantom";
type GuideStep = "install" | "client" | "js" | "laravel" | "node";

const endpoints = [
  {
    method: "POST",
    path: "/api/oauth/par",
    desc: "Pushed Authorization Request (RFC 9126) + PKCE + DPoP key binding",
    auth: "DPoP Header",
    requestLabel: "Request Body (JSON)",
    requestCode: `POST /api/oauth/par
DPoP: <dpop_jwt>
Content-Type: application/json

{
  "client_id": "app-b",
  "redirect_uri": "http://localhost:3000/callback",
  "code_challenge": "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  "code_challenge_method": "S256",
  "scope": "openid profile email",
  "state": "random_csrf_state"
}`,
    responseLabel: "Response (201 Created)",
    responseCode: `{
  "request_uri": "urn:ietf:params:oauth:request_uri:8xLOxBtZp8...",
  "expires_in": 60
}`,
  },
  {
    method: "GET",
    path: "/oauth/authorize",
    desc: "Web consent & silent SSO menggunakan request_uri berumur 60 detik",
    auth: "SSO Session Cookie",
    requestLabel: "Query Parameters",
    requestCode: `GET /oauth/authorize?client_id=app-b&request_uri=urn%3Aietf%3Aparams%3Aoauth%3Arequest_uri%3A8xLOxBtZp8...`,
    responseLabel: "Response (302 Found)",
    responseCode: `HTTP/1.1 302 Found
Location: http://localhost:3000/callback?code=sso_code_...&state=random_csrf_state`,
  },
  {
    method: "POST",
    path: "/api/oauth/token",
    desc: "Tukar code / refresh_token menjadi Opaque Token + Rotating Refresh Token",
    auth: "DPoP + PKCE Verifier",
    requestLabel: "Request Body (JSON)",
    requestCode: `POST /api/oauth/token
DPoP: <dpop_jwt>
Content-Type: application/json

{
  "grant_type": "authorization_code",
  "client_id": "app-b",
  "code": "sso_code_...",
  "redirect_uri": "http://localhost:3000/callback",
  "code_verifier": "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
}`,
    responseLabel: "Response (200 OK)",
    responseCode: `{
  "token_type": "DPoP",
  "access_token": "sso_at_...",
  "refresh_token": "sso_rt_...",
  "expires_in": 300,
  "scope": "openid profile email"
}`,
  },
  {
    method: "POST",
    path: "/api/oauth/introspect",
    desc: "Tukar Opaque Token menjadi Internal Short-Lived JWT (60 detik)",
    auth: "Resource Server",
    requestLabel: "Request Body (JSON)",
    requestCode: `POST /api/oauth/introspect
Content-Type: application/json

{
  "token": "sso_at_...",
  "dpop_jkt": "optional_jwk_thumbprint"
}`,
    responseLabel: "Response (200 OK)",
    responseCode: `{
  "active": true,
  "sub": "ppid_7a9f2c...",
  "client_id": "app-b",
  "scope": "openid profile email",
  "session_id": 12,
  "cnf": { "jkt": "0ZcOCORZNYy-DWpqq30j..." },
  "internal_jwt": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}`,
  },
  {
    method: "GET",
    path: "/api/oauth/userinfo",
    desc: "Ambil profil user dengan sub berupa Pairwise ID (PPID)",
    auth: "Authorization: DPoP + ath",
    requestLabel: "Request Headers",
    requestCode: `GET /api/oauth/userinfo
Authorization: DPoP sso_at_...
DPoP: <dpop_jwt_dengan_ath>`,
    responseLabel: "Response (200 OK)",
    responseCode: `{
  "sub": "ppid_7a9f2c...",
  "name": "Tarsier Demo",
  "email": "tarsier@faizdevs.my.id"
}`,
  },
  {
    method: "POST",
    path: "/api/oauth/revoke",
    desc: "Cabut sesi & seluruh token keluarga secara instan",
    auth: "Token",
    requestLabel: "Request Body (JSON)",
    requestCode: `POST /api/oauth/revoke
Content-Type: application/json

{
  "token": "sso_at_..."
}`,
    responseLabel: "Response (200 OK)",
    responseCode: `{
  "revoked": true
}`,
  },
];

const jsStep1Helper = `const encoder = new TextEncoder();

const b64u = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\\+/g, "-")
    .replace(/\\//g, "_")
    .replace(/=+$/, "");

const sha256 = (value) => crypto.subtle.digest("SHA-256", encoder.encode(value));

export async function createPkce() {
  const verifier = b64u(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64u(await sha256(verifier));
  return { verifier, challenge };
}

export async function signDpop(privateKey, pubJwk, htm, htu, accessToken) {
  const header = b64u(encoder.encode(JSON.stringify({ typ: "dpop+jwt", alg: "ES256", jwk: pubJwk })));
  const claims = { jti: crypto.randomUUID(), htm, htu, iat: Math.floor(Date.now() / 1000) };

  if (accessToken) {
    claims.ath = b64u(await sha256(accessToken));
  }

  const payload = b64u(encoder.encode(JSON.stringify(claims)));
  const signingInput = encoder.encode(\`\${header}.\${payload}\`);
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, signingInput);

  return \`\${header}.\${payload}.\${b64u(signature)}\`;
}`;

const jsStep2Login = `import { createPkce, signDpop } from "./dpop";

const SSO_URL = "http://localhost:8090";
const CLIENT_ID = "app-b";
const REDIRECT_URI = "http://localhost:3000/callback";

export async function startSsoLogin() {
  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );

  const { kty, crv, x, y } = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
  const pubJwk = { kty, crv, x, y };
  const privJwk = await crypto.subtle.exportKey("jwk", keyPair.privateKey);
  const { verifier, challenge } = await createPkce();

  sessionStorage.setItem("pkce_verifier", verifier);
  sessionStorage.setItem("dpop_pub", JSON.stringify(pubJwk));
  sessionStorage.setItem("dpop_priv", JSON.stringify(privJwk));

  const parUrl = \`\${SSO_URL}/api/oauth/par\`;
  const res = await fetch(parUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      DPoP: await signDpop(keyPair.privateKey, pubJwk, "POST", parUrl),
    },
    body: JSON.stringify({
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      code_challenge: challenge,
      code_challenge_method: "S256",
    }),
  });

  if (!res.ok) throw new Error("PAR request failed");
  const { request_uri } = await res.json();

  const params = new URLSearchParams({ client_id: CLIENT_ID, request_uri });
  window.location.href = \`\${SSO_URL}/oauth/authorize?\${params}\`;
}`;

const jsStep3Callback = `import { signDpop } from "./dpop";

const SSO_URL = "http://localhost:8090";
const CLIENT_ID = "app-b";
const REDIRECT_URI = "http://localhost:3000/callback";

export async function handleCallback() {
  const code = new URLSearchParams(window.location.search).get("code");
  if (!code) throw new Error("Missing authorization code");

  const pubJwk = JSON.parse(sessionStorage.getItem("dpop_pub"));
  const privJwk = JSON.parse(sessionStorage.getItem("dpop_priv"));
  const privKey = await crypto.subtle.importKey(
    "jwk",
    privJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );

  const tokenUrl = \`\${SSO_URL}/api/oauth/token\`;
  const tokenRes = await fetch(tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      DPoP: await signDpop(privKey, pubJwk, "POST", tokenUrl),
    },
    body: JSON.stringify({
      grant_type: "authorization_code",
      client_id: CLIENT_ID,
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: sessionStorage.getItem("pkce_verifier"),
    }),
  });

  if (!tokenRes.ok) throw new Error("Token exchange failed");
  const { access_token } = await tokenRes.json();

  const userinfoUrl = \`\${SSO_URL}/api/oauth/userinfo\`;
  const userRes = await fetch(userinfoUrl, {
    headers: {
      Authorization: \`DPoP \${access_token}\`,
      DPoP: await signDpop(privKey, pubJwk, "GET", userinfoUrl, access_token),
    },
  });

  if (!userRes.ok) throw new Error("Failed to fetch userinfo");
  return userRes.json();
}`;

const laravelStep1Helper = `<?php

namespace App\\Services;

use Illuminate\\Support\\Facades\\Http;
use Illuminate\\Support\\Str;

class TarsierSsoClient
{
    public function base64Url(string $data): string
    {
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
    }

    public function pkceChallenge(string $verifier): string
    {
        return $this->base64Url(hash('sha256', $verifier, true));
    }

    public function makeDpopProof(string $method, string $url, ?string $accessToken = null): string
    {
        $privateKey = openssl_pkey_get_private(file_get_contents(storage_path('app/tarsier_dpop.pem')));
        $details = openssl_pkey_get_details($privateKey);

        $jwk = [
            'kty' => 'EC',
            'crv' => 'P-256',
            'x' => $this->base64Url(str_pad($details['ec']['x'], 32, "\\x00", STR_PAD_LEFT)),
            'y' => $this->base64Url(str_pad($details['ec']['y'], 32, "\\x00", STR_PAD_LEFT)),
        ];

        $claims = [
            'jti' => (string) Str::uuid(),
            'htm' => $method,
            'htu' => $url,
            'iat' => time(),
        ];

        if ($accessToken !== null) {
            $claims['ath'] = $this->base64Url(hash('sha256', $accessToken, true));
        }

        $header = $this->base64Url(json_encode(['typ' => 'dpop+jwt', 'alg' => 'ES256', 'jwk' => $jwk]));
        $payload = $this->base64Url(json_encode($claims));

        openssl_sign("$header.$payload", $signature, $privateKey, OPENSSL_ALGO_SHA256);

        return "$header.$payload." . $this->base64Url($signature);
    }

    public function postWithDpop(string $path, array $body): array
    {
        $url = config('services.tarsier.url') . $path;

        return Http::withHeaders(['DPoP' => $this->makeDpopProof('POST', $url)])
            ->post($url, $body)
            ->throw()
            ->json();
    }

    public function getUserInfo(string $accessToken): array
    {
        $url = config('services.tarsier.url') . '/api/oauth/userinfo';

        return Http::withHeaders([
            'Authorization' => "DPoP $accessToken",
            'DPoP' => $this->makeDpopProof('GET', $url, $accessToken),
        ])->get($url)->throw()->json();
    }
}`;

const laravelStep2Routes = `<?php

use App\\Services\\TarsierSsoClient;
use Illuminate\\Http\\Request;
use Illuminate\\Support\\Str;

Route::get('/sso/login', function (TarsierSsoClient $sso) {
    $verifier = Str::random(64);
    session(['pkce_verifier' => $verifier]);

    $par = $sso->postWithDpop('/api/oauth/par', [
        'client_id' => config('services.tarsier.client_id'),
        'redirect_uri' => route('sso.callback'),
        'code_challenge' => $sso->pkceChallenge($verifier),
        'code_challenge_method' => 'S256',
    ]);

    $query = http_build_query([
        'client_id' => config('services.tarsier.client_id'),
        'request_uri' => $par['request_uri'],
    ]);

    return redirect(config('services.tarsier.url') . "/oauth/authorize?$query");
});

Route::get('/sso/callback', function (Request $request, TarsierSsoClient $sso) {
    $tokens = $sso->postWithDpop('/api/oauth/token', [
        'grant_type' => 'authorization_code',
        'client_id' => config('services.tarsier.client_id'),
        'code' => $request->query('code'),
        'redirect_uri' => route('sso.callback'),
        'code_verifier' => session()->pull('pkce_verifier'),
    ]);

    return $sso->getUserInfo($tokens['access_token']);
})->name('sso.callback');`;

const nodeStep1Middleware = `const SSO_URL = process.env.TARSIER_SSO_URL ?? "http://localhost:8090";

function extractToken(authHeader = "") {
  const match = authHeader.match(/^(DPoP|Bearer)\\s+(.+)$/i);
  return match ? match[2].trim() : null;
}

export async function verifyTarsierToken(req, res, next) {
  const token = extractToken(req.headers.authorization);
  if (!token) {
    return res.status(401).json({ error: "missing_token" });
  }

  try {
    const response = await fetch(\`\${SSO_URL}/api/oauth/introspect\`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });

    if (!response.ok) {
      return res.status(502).json({ error: "sso_introspect_failed" });
    }

    const data = await response.json();
    if (!data.active) {
      return res.status(401).json({ error: "token_invalid_or_revoked" });
    }

    req.headers["x-internal-jwt"] = data.internal_jwt;
    req.user = { sub: data.sub, scope: data.scope };

    return next();
  } catch {
    return res.status(502).json({ error: "sso_introspect_unavailable" });
  }
}`;

const nodeStep2Usage = `import express from "express";
import { verifyTarsierToken } from "./middleware/verifyTarsierToken.js";

const app = express();

app.get("/api/profile", verifyTarsierToken, (req, res) => {
  res.json({
    pairwise_id: req.user.sub,
    scope: req.user.scope,
  });
});`;

const HomeApp: React.FC = () => {
  const [activeTab, setActiveTab] = useState<LogicTab>("auth");
  const [guideStep, setGuideStep] = useState<GuideStep>("install");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#0a0a0c] text-[#f4f4f2] selection:bg-[#FF4F18]/30">
      {/* Subtle top ambient glow for glass refraction */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-[560px] opacity-60"
        style={{
          background:
            "radial-gradient(ellipse 65% 50% at 50% -10%, rgba(255, 79, 24, 0.18), transparent 70%), radial-gradient(ellipse 45% 40% at 75% 30%, rgba(255, 255, 255, 0.05), transparent 70%)",
        }}
      />

      {/* Minimalist Glass Top Bar */}
      <header className="sticky top-0 z-40 border-b border-white/[0.1] bg-[#0a0a0c]/65 backdrop-blur-xl shadow-[inset_0_-1px_0_rgba(255,255,255,0.04)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <a href="/" className="flex items-center gap-3">
            <TsLogo className="h-8 w-8" />
            <span className="text-base font-semibold tracking-tight">TarsierSSO</span>
          </a>

          <nav className="hidden items-center gap-7 text-sm text-zinc-400 md:flex">
            <a href="#produk" className="transition-colors hover:text-white">Produk</a>
            <a href="#logika" className="transition-colors hover:text-white">Arsitektur</a>
            <a href="#penggunaan" className="transition-colors hover:text-white">API Docs</a>
            <a href="#integrasi" className="transition-colors hover:text-white">Integrasi Client</a>
            <a href="/playground" className="transition-colors hover:text-white">Playground</a>
          </nav>

          <div className="flex items-center gap-2.5">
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
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white md:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="border-t border-white/[0.08] bg-[#0a0a0c]/95 px-4 py-3 backdrop-blur-xl md:hidden">
            <div className="flex flex-col gap-1 text-sm text-zinc-300">
              <a href="#produk" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-2 hover:bg-white/[0.05] hover:text-white">Produk</a>
              <a href="#logika" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-2 hover:bg-white/[0.05] hover:text-white">Arsitektur</a>
              <a href="#penggunaan" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-2 hover:bg-white/[0.05] hover:text-white">API Docs</a>
              <a href="#integrasi" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-2 hover:bg-white/[0.05] hover:text-white">Integrasi Client</a>
              <a href="/playground" onClick={() => setMobileMenuOpen(false)} className="rounded-lg px-3 py-2 hover:bg-white/[0.05] hover:text-white">Playground</a>
            </div>
          </nav>
        )}
      </header>

      <main className="relative mx-auto max-w-6xl px-4 sm:px-6">
        {/* Centered Laravel-inspired Editorial Hero */}
        <section id="produk" className="pt-12 pb-14 text-center sm:pt-24 sm:pb-20">
          <h1 className="mx-auto max-w-4xl text-3xl font-bold tracking-tight text-white sm:text-6xl sm:leading-[1.08]">
            Single Sign-On Zero-Trust untuk aplikasi modern.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base font-normal leading-relaxed text-zinc-400 sm:mt-6 sm:text-xl">
            Dibangun di atas Laravel 13 untuk menggantikan Bearer Token konvensional. Setiap sesi terikat
            kunci perangkat (DPoP), tahan <em>race condition</em>, dan dapat dicabut seketika.
          </p>

          <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:mt-9 sm:flex-row sm:items-center">
            <Button className="h-11 w-full bg-[#FF4F18] px-6 text-sm font-semibold text-white hover:bg-[#e54312] sm:w-auto" asChild>
              <a href="#integrasi">
                Mulai Integrasi
                <ArrowRight className="ml-2 h-4 w-4" />
              </a>
            </Button>
            <Button variant="outline" className="h-11 w-full border-white/15 bg-white/[0.03] px-6 text-sm text-zinc-200 hover:bg-white/[0.08] sm:w-auto" asChild>
              <a href="/playground">Coba Interactive Flow</a>
            </Button>
          </div>

          {/* Laptop Screen Mockup (Motion Graphic Video Preview) */}
          <div className="mx-auto mt-10 max-w-4xl sm:mt-14">
            {/* Laptop Lid & Bezel */}
            <div className="relative mx-auto rounded-t-[16px] border border-white/15 bg-gradient-to-b from-[#1a1a1f] to-[#101014] p-2 pb-3 shadow-[0_28px_80px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.12)] sm:rounded-t-[22px] sm:p-3.5 sm:pb-5">
              {/* Top Webcam Dot + Fullscreen link */}
              <div className="mb-2 flex items-center justify-between px-2">
                <span />
                <div className="hidden h-1.5 w-12 rounded-sm bg-zinc-800/90 sm:block" />
                <a
                  href="/motion/tarsier-sso-flow.html"
                  className="font-mono text-[10px] text-zinc-400 transition-colors hover:text-white"
                >
                  Fullscreen ↗
                </a>
              </div>

              {/* Inner Screen */}
              <div className="overflow-hidden rounded-[8px] border border-white/10 bg-black shadow-inner sm:rounded-[10px]">
                <img
                  src="/motion/tarsier-sso-flow.gif"
                  alt="TarsierSSO Zero-Trust SSO Flow"
                  className="aspect-video w-full bg-black object-cover"
                />
              </div>
            </div>

            {/* Laptop Hinge & Aluminum Base */}
            <div className="relative mx-0 h-3 rounded-b-xl border border-t-0 border-white/15 bg-gradient-to-b from-[#27272e] via-[#18181d] to-[#0e0e12] shadow-[0_18px_40px_rgba(0,0,0,0.9)] sm:-mx-6 sm:h-4">
              <div className="mx-auto h-1.5 w-16 rounded-b-md border-x border-b border-white/10 bg-[#111115] sm:w-28" />
            </div>
          </div>
        </section>

        {/* Laravel-style Bento Grid Features */}
        <section className="border-t border-white/[0.08] py-20">
          <div className="mb-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                Dirancang untuk menutup celah SSO klasik.
              </h2>
            </div>
            <p className="max-w-md text-base font-normal leading-relaxed text-zinc-400">
              Enam mekanisme proteksi bawaan yang bekerja otomatis tanpa konfigurasi rumit di sisi client.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: KeyRound,
                title: "Sender-Constrained (DPoP)",
                body: "Token diikat ke public key perangkat (EC P-256 / RS256) dengan validasi htm, htu, ath, dan anti-replay jti.",
              },
              {
                icon: Lock,
                title: "PAR + PKCE (S256)",
                body: "Parameter otorisasi dikirim ke POST /api/oauth/par sebelum redirect sehingga URL browser bebas manipulasi.",
              },
              {
                icon: Layers,
                title: "Phantom Token Pattern",
                body: "Client memegang Opaque Token (sso_at_...); API Gateway menukarnya menjadi Internal JWT berumur 60 detik.",
              },
              {
                icon: RefreshCw,
                title: "Refresh Rotation & Reuse",
                body: "Setiap refresh mengganti token family. Pemakaian ulang token lama langsung mencabut seluruh sesi keluarga.",
              },
              {
                icon: Activity,
                title: "PPID & Adaptive Risk",
                body: "Identitas sub diisolasi per aplikasi (Pairwise ID) agar tidak bisa dilacak lintas layanan, plus audit log.",
              },
              {
                icon: CheckCircle2,
                title: "Anti-Race Condition",
                body: "Penukaran code, rotasi refresh token, dan konsumsi PAR dikunci dengan DB::transaction() + lockForUpdate().",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="group rounded-xl border border-white/[0.09] bg-white/[0.025] p-6 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] transition-colors hover:border-white/20 hover:bg-white/[0.04]"
                >
                  <Icon className="mb-4 h-5 w-5 text-[#FF4F18]" />
                  <h3 className="text-[17px] font-semibold tracking-tight text-white">{item.title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-zinc-400">{item.body}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* System Logic Section */}
        <section id="logika" className="border-t border-white/[0.08] py-20">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">Logika Aplikasi</h2>
            </div>

            <div role="tablist" className="flex w-full overflow-x-auto rounded-lg border border-white/10 bg-white/[0.04] p-1 backdrop-blur-md sm:inline-flex sm:w-auto">
              {(
                [
                  { id: "auth", label: "Alur Autentikasi" },
                  { id: "race", label: "Anti-Race Condition" },
                  { id: "phantom", label: "Phantom Token" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`shrink-0 whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    activeTab === tab.id ? "bg-white text-black" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.1] bg-white/[0.03] p-6 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] sm:p-8">
            {activeTab === "auth" && (
              <ol className="space-y-4 text-[15px] leading-relaxed text-zinc-400 sm:text-base">
                <li><strong className="font-semibold text-white">1. Keypair & PKCE:</strong> Client membuat keypair EC P-256 (DPoP) dan <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">code_verifier</code> / <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">code_challenge</code>.</li>
                <li><strong className="font-semibold text-white">2. PAR Request:</strong> Client mengirim parameter ke <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">POST /api/oauth/par</code> dengan header <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">DPoP</code>; server menyimpan thumbprint <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">dpop_jkt</code> dan mengembalikan <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">request_uri</code>.</li>
                <li><strong className="font-semibold text-white">3. Web Authorize:</strong> Browser diarahkan ke <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">/oauth/authorize</code>. Jika belum ada sesi SSO, user login lewat <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">/login</code> (Email atau Passkey FIDO2).</li>
                <li><strong className="font-semibold text-white">4. Token Exchange:</strong> Client menukar <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">code</code> + <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">code_verifier</code> + DPoP proof di <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">POST /api/oauth/token</code>.</li>
              </ol>
            )}
            {activeTab === "race" && (
              <div className="space-y-4 text-[15px] leading-relaxed text-zinc-400 sm:text-base">
                <p>
                  Untuk mencegah serangan TOCTOU (mengirim puluhan request paralel dengan <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">code</code> atau{" "}
                  <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">refresh_token</code> yang sama), seluruh endpoint sensitif dibungkus dalam{" "}
                  <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">DB::transaction()</code> + <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">lockForUpdate()</code>.
                </p>
                <p>
                  Pembaruan status memakai <em>atomic conditional update</em> (<code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">whereNull('used_at')-&gt;update(...) === 1</code>).
                  Hanya 1 request yang dapat mengklaim token; sisanya otomatis ditolak dengan <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">400/401 invalid_grant</code>.
                </p>
              </div>
            )}
            {activeTab === "phantom" && (
              <div className="space-y-4 text-[15px] leading-relaxed text-zinc-400 sm:text-base">
                <p>
                  Access token yang diterima client hanyalah string acak (<code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">sso_at_...</code>) yang hash-nya disimpan di cache per{" "}
                  <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">session_id</code>.
                </p>
                <p>
                  Saat API Gateway memanggil <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">POST /api/oauth/introspect</code>, server mengecek status aktif <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">SsoSession</code> lalu mencetak JWT internal berumur 60 detik dengan <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-zinc-200">sub</code> berupa Pairwise ID.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Swagger / OpenAPI Documentation */}
        <section id="penggunaan" className="border-t border-white/[0.08] py-20">
          <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
            <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">Dokumentasi Endpoint</h2>
            <p className="mt-2 text-sm text-zinc-400">
              Spesifikasi lengkap header, request body, dan response schema tersedia di Swagger UI (OpenAPI 3.0).
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button asChild size="sm" className="bg-white text-black hover:bg-zinc-200">
                <a href="/docs">
                  Buka Swagger UI
                  <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                </a>
              </Button>
              <Button asChild size="sm" variant="outline" className="border-white/15 bg-white/[0.03] text-zinc-200 hover:bg-white/[0.08]">
                <a href="/openapi.json" target="_blank" rel="noopener noreferrer">
                  openapi.json
                </a>
              </Button>
            </div>
          </div>
        </section>

        {/* Client Integration Guide (Laravel-inspired 2-column docs) */}
        <section id="integrasi" className="border-t border-white/[0.08] py-14 sm:py-20">
          <div className="mb-8 sm:mb-12">
            <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Panduan Setup &amp; Integrasi Client
            </h2>
          </div>

          <div className="grid gap-8 lg:grid-cols-[240px_1fr] lg:gap-10">
            {/* Horizontal scrollable pills on mobile, vertical rail on desktop */}
            <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
              <div className="flex gap-2 overflow-x-auto pb-2 lg:block lg:space-y-0 lg:border-l lg:border-white/[0.1] lg:pb-0">
                {(
                  [
                    { id: "install", label: "Install Server SSO" },
                    { id: "client", label: "Daftarkan Client & Secret" },
                    { id: "js", label: "Integrasi JavaScript" },
                    { id: "laravel", label: "Integrasi Laravel (PHP)" },
                    { id: "node", label: "API Gateway (Node.js)" },
                  ] as const
                ).map((item) => {
                  const active = guideStep === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setGuideStep(item.id)}
                      className={`shrink-0 whitespace-nowrap rounded-lg border px-3.5 py-2 text-left text-xs transition-colors lg:-ml-[1px] lg:block lg:w-full lg:rounded-none lg:border-0 lg:border-l-2 lg:px-0 lg:py-2.5 lg:pl-4 lg:text-[15px] ${
                        active
                          ? "border-white/30 bg-white/10 font-semibold text-white lg:border-white lg:bg-transparent"
                          : "border-white/10 bg-white/[0.02] font-normal text-zinc-400 hover:text-zinc-200 lg:border-transparent lg:bg-transparent lg:text-zinc-500 lg:hover:text-zinc-300"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Right open editorial content + CodeBlock */}
            <div className="min-w-0 space-y-6">
              {guideStep === "install" && (
                <>
                  <p className="text-lg font-normal leading-relaxed text-zinc-400 sm:text-xl">
                    <strong className="font-semibold text-white">Pasang di Laravel baru lewat satu perintah Composer.</strong>{" "}
                    Package tersedia resmi di Packagist dan GitHub. Jalankan CLI untuk setup konfigurasi, migrasi, user, dan OAuth client.
                  </p>
                  <div className="flex flex-wrap gap-2 font-mono text-xs text-zinc-400">
                    {["PHP 8.3+", "Laravel 12 / 13", "PostgreSQL / MySQL / SQLite", "HTTPS (FIDO2 Passkey)"].map((req) => (
                      <span key={req} className="rounded border border-white/10 bg-white/[0.03] px-2.5 py-1">
                        {req}
                      </span>
                    ))}
                  </div>
                  <CodeBlock
                    filename="terminal"
                    language="Shell"
                    code={`composer require faizdevs/tarsier-sso
php artisan tarsier:install
php artisan tarsier:user
php artisan tarsier:client`}
                  />
                  <div className="flex flex-wrap gap-3 pt-1 text-xs">
                    <a
                      href="https://packagist.org/packages/faizdevs/tarsier-sso"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-md border border-white/15 bg-white/[0.03] px-3 py-1.5 font-mono text-zinc-200 transition-colors hover:border-white/30 hover:bg-white/[0.08]"
                    >
                      Packagist: faizdevs/tarsier-sso ↗
                    </a>
                    <a
                      href="https://github.com/killukeren/tarsier-sso"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-md border border-white/15 bg-white/[0.03] px-3 py-1.5 font-mono text-zinc-200 transition-colors hover:border-white/30 hover:bg-white/[0.08]"
                    >
                      GitHub: killukeren/tarsier-sso ↗
                    </a>
                  </div>
                </>
              )}

              {guideStep === "client" && (
                <>
                  <p className="text-lg font-normal leading-relaxed text-zinc-400 sm:text-xl">
                    <strong className="font-semibold text-white">Tanpa client_secret statis yang rawan bocor.</strong>{" "}
                    Keamanan aplikasi client dijaga oleh DPoP Keypair (Private Key milik client) dan PKCE S256. Daftarkan client langsung lewat CLI <code className="font-mono text-sm text-zinc-200">tarsier:client</code>.
                  </p>
                  <div className="space-y-2 text-sm leading-relaxed text-zinc-400">
                    <p>
                      <strong className="text-zinc-200">Banyak aplikasi (<code className="font-mono text-xs">app-a</code>, <code className="font-mono text-xs">app-b</code>, <code className="font-mono text-xs">app-c</code>):</strong>{" "}
                      Jalankan <code className="font-mono text-xs text-zinc-200">php artisan tarsier:client</code> satu kali untuk masing-masing aplikasi agar tiap aplikasi punya <code className="font-mono text-xs text-zinc-200">client_id</code> dan <code className="font-mono text-xs text-zinc-200">sector_identifier</code> (Pairwise ID) sendiri.
                    </p>
                    <p>
                      <strong className="text-zinc-200">Multiple Redirect URI dalam satu aplikasi:</strong>{" "}
                      Pisahkan beberapa callback URL dengan koma pada <code className="font-mono text-xs text-zinc-200">--redirect</code> (misalnya untuk URL lokal dan production).
                    </p>
                  </div>
                  <div className="space-y-5">
                    <CodeBlock
                      filename="terminal"
                      language="Shell"
                      code={`php artisan tarsier:client \\
  --name="App A" \\
  --id="app-a" \\
  --redirect="https://app-a.test/sso/callback,http://localhost:8001/sso/callback" \\
  --sector="app-a.test"

php artisan tarsier:client \\
  --name="App B" \\
  --id="app-b" \\
  --redirect="https://app-b.test/sso/callback,http://localhost:8002/sso/callback" \\
  --sector="app-b.test"`}
                    />
                    <CodeBlock
                      filename=".env (Project Aplikasi Client)"
                      language="Env"
                      code={`TARSIER_SSO_URL=https://sso.domainmu.com
TARSIER_CLIENT_ID=app-b
TARSIER_REDIRECT_URI=https://app-b.test/sso/callback`}
                    />
                  </div>
                </>
              )}

              {guideStep === "js" && (
                <>
                  <p className="text-lg font-normal leading-relaxed text-zinc-400 sm:text-xl">
                    <strong className="font-semibold text-white">Integrasi Frontend SPA tanpa library tambahan.</strong>{" "}
                    Dipecah jadi 3 file/fungsi kecil: helper kriptografi, fungsi redirect login, dan handler callback.
                  </p>
                  <div className="space-y-6">
                    <div>
                      <p className="mb-2 text-sm text-zinc-400">
                        <strong className="text-white">1. Buat helper PKCE dan DPoP.</strong>{" "}
                        Simpan fungsi untuk membuat code verifier dan tanda tangan DPoP di <code className="font-mono text-xs text-zinc-200">src/auth/dpop.js</code>.
                      </p>
                      <CodeBlock code={jsStep1Helper} filename="src/auth/dpop.js" language="JavaScript" />
                    </div>
                    <div>
                      <p className="mb-2 text-sm text-zinc-400">
                        <strong className="text-white">2. Buat fungsi untuk tombol login.</strong>{" "}
                        Panggil fungsi ini saat user klik login untuk mengirim request PAR lalu mengarahkan browser ke halaman otorisasi.
                      </p>
                      <CodeBlock code={jsStep2Login} filename="src/auth/startLogin.js" language="JavaScript" />
                    </div>
                    <div>
                      <p className="mb-2 text-sm text-zinc-400">
                        <strong className="text-white">3. Tangani halaman callback.</strong>{" "}
                        Tukar <code className="font-mono text-xs text-zinc-200">code</code> dari URL menjadi access token, lalu ambil profil user dengan Pairwise ID (PPID).
                      </p>
                      <CodeBlock code={jsStep3Callback} filename="src/pages/Callback.js" language="JavaScript" />
                    </div>
                  </div>
                </>
              )}

              {guideStep === "laravel" && (
                <>
                  <p className="text-lg font-normal leading-relaxed text-zinc-400 sm:text-xl">
                    <strong className="font-semibold text-white">Integrasi backend Laravel dalam 2 langkah.</strong>{" "}
                    Buat service khusus untuk menandatangani request DPoP, lalu daftarkan route <code className="font-mono text-sm text-zinc-200">/sso/login</code> dan <code className="font-mono text-sm text-zinc-200">/sso/callback</code>.
                  </p>
                  <div className="space-y-6">
                    <div>
                      <p className="mb-2 text-sm text-zinc-400">
                        <strong className="text-white">1. Buat service klien SSO.</strong>{" "}
                        Pastikan private key EC P-256 sudah tersimpan di <code className="font-mono text-xs text-zinc-200">storage/app/tarsier_dpop.pem</code> agar service bisa membuat proof DPoP.
                      </p>
                      <CodeBlock code={laravelStep1Helper} filename="app/Services/TarsierSsoClient.php" language="PHP / Laravel" />
                    </div>
                    <div>
                      <p className="mb-2 text-sm text-zinc-400">
                        <strong className="text-white">2. Daftarkan route login dan callback.</strong>{" "}
                        Inject <code className="font-mono text-xs text-zinc-200">TarsierSsoClient</code> untuk mengarahkan user ke server SSO dan menukar code menjadi data profil.
                      </p>
                      <CodeBlock code={laravelStep2Routes} filename="routes/web.php" language="PHP / Laravel" />
                    </div>
                  </div>
                </>
              )}

              {guideStep === "node" && (
                <>
                  <p className="text-lg font-normal leading-relaxed text-zinc-400 sm:text-xl">
                    <strong className="font-semibold text-white">Validasi instan di API Gateway.</strong>{" "}
                    Cukup buat 1 middleware untuk mengecek token ke <code className="font-mono text-sm text-zinc-200">/api/oauth/introspect</code>, lalu pasang di route Express kamu.
                  </p>
                  <div className="space-y-6">
                    <div>
                      <p className="mb-2 text-sm text-zinc-400">
                        <strong className="text-white">1. Buat middleware introspect.</strong>{" "}
                        Middleware ini memvalidasi Opaque Token dari client ke server SSO dan meneruskan <code className="font-mono text-xs text-zinc-200">internal_jwt</code> ke layanan internal.
                      </p>
                      <CodeBlock code={nodeStep1Middleware} filename="middleware/verifyTarsierToken.js" language="Node.js" />
                    </div>
                    <div>
                      <p className="mb-2 text-sm text-zinc-400">
                        <strong className="text-white">2. Pasang middleware di endpoint API.</strong>{" "}
                        Setelah token lolos validasi, endpoint bisa langsung membaca identitas user dari <code className="font-mono text-xs text-zinc-200">req.user.sub</code>.
                      </p>
                      <CodeBlock code={nodeStep2Usage} filename="server.js" language="Node.js" />
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </section>
      </main>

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
              <a href="#produk" className="transition-colors hover:text-white">Produk</a>
              <a href="#logika" className="transition-colors hover:text-white">Arsitektur</a>
              <a href="#penggunaan" className="transition-colors hover:text-white">API Docs</a>
              <a href="/playground" className="transition-colors hover:text-white">Playground</a>
              <a href="/login" className="transition-colors hover:text-white">Login</a>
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
};

export default HomeApp;
