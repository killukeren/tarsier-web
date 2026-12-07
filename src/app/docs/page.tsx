"use client";

import Script from "next/script";
import Link from "next/link";

declare global {
  interface Window {
    SwaggerUIBundle?: {
      (config: Record<string, unknown>): void;
      presets: { apis: unknown };
      SwaggerUIStandalonePreset: unknown;
    };
  }
}

export default function DocsPage() {
  return (
    <div className="min-h-screen bg-[#fafafa] text-black">
      <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
      <header className="flex items-center justify-between border-b border-white/10 bg-[#0a0a0c] px-6 py-3 text-[#f4f4f2]">
        <div className="text-[15px] font-semibold text-white">
          Tarsier<span className="text-[#FF4F18]">SSO</span> API Reference
        </div>
        <nav className="flex items-center gap-4 text-[13px] text-zinc-400">
          <Link href="/" className="hover:text-white">Portal</Link>
          <a href="/openapi.json" target="_blank" rel="noopener noreferrer" className="hover:text-white">
            openapi.json
          </a>
        </nav>
      </header>
      <div id="swagger-ui" />
      <Script
        src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"
        strategy="afterInteractive"
        onLoad={() => {
          if (window.SwaggerUIBundle) {
            window.SwaggerUIBundle({
              url: "/openapi.json",
              dom_id: "#swagger-ui",
              deepLinking: true,
              presets: [
                window.SwaggerUIBundle.presets.apis,
                window.SwaggerUIBundle.SwaggerUIStandalonePreset,
              ],
              layout: "BaseLayout",
            });
          }
        }}
      />
    </div>
  );
}
