"use client";

import React, { useState } from "react";
import { Check, Copy, FileCode2 } from "lucide-react";

interface CodeBlockProps {
  code: string;
  filename: string;
  language: string;
}

const TOKEN_REGEX =
  /(\/\/.*$|#.*$|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|\$[A-Za-z_]\w*|\b(?:use|class|public|private|function|return|if|try|catch|async|await|const|let|export|new|throw|true|false|null|array|string|int|bool)\b|\b[A-Z][A-Za-z0-9_]*\b|\b[a-z_][A-Za-z0-9_]*(?=\s*\())/gm;

function highlightLine(line: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  TOKEN_REGEX.lastIndex = 0;

  while ((match = TOKEN_REGEX.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }

    const tok = match[0];
    let cls = "text-zinc-200";

    if (tok.startsWith("//") || tok.startsWith("#")) {
      cls = "text-zinc-500 italic";
    } else if (tok.startsWith("'") || tok.startsWith('"') || tok.startsWith("`")) {
      cls = "text-emerald-400";
    } else if (tok.startsWith("$")) {
      cls = "text-orange-200";
    } else if (/^(use|class|public|private|function|return|if|try|catch|async|await|const|let|export|new|throw|true|false|null|array|string|int|bool)$/.test(tok)) {
      cls = "text-[#FF6B42] font-medium";
    } else if (/^[A-Z]/.test(tok)) {
      cls = "text-amber-300";
    } else {
      cls = "text-sky-300";
    }

    nodes.push(
      <span key={`${match.index}-${tok}`} className={cls}>
        {tok}
      </span>
    );
    lastIndex = TOKEN_REGEX.lastIndex;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [" "];
}

export const CodeBlock: React.FC<CodeBlockProps> = ({ code, filename, language }) => {
  const [copied, setCopied] = useState(false);
  const lines = code.split("\n");

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="overflow-hidden rounded-xl border border-white/[0.1] bg-[#09090b]/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-white/[0.03] px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 font-mono text-xs text-zinc-300">
          <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#FF4F18]" />
          <span className="truncate">{filename}</span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden rounded border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400 sm:inline-flex">
            {language}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-zinc-300 transition-colors hover:bg-white/[0.1] hover:text-white"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto p-4 font-mono text-xs leading-relaxed">
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr key={idx} className="hover:bg-white/[0.02]">
                <td className="w-9 select-none pr-4 text-right align-top text-zinc-600">{idx + 1}</td>
                <td className="whitespace-pre text-zinc-200">{highlightLine(line)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
