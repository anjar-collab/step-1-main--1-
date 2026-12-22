import { MessageResponse } from "@/components/ai-elements/message";
import { cjk } from "@streamdown/cjk";
import { code } from "@streamdown/code";
import { createMathPlugin } from "@streamdown/math";
import { mermaid } from "@streamdown/mermaid";
import "katex/dist/katex.min.css";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Check, Code2, Copy, Play } from "lucide-react";
import { useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { CodeBlock } from "streamdown";

const PREVIEWABLE = /^(html|xml|svg)$/i;

function collectText(node: ReactNode): string {
  if (node == null || node === false || node === true) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(collectText).join("");
  if (typeof node === "object" && "props" in (node as never)) {
    const props = (node as { props?: { children?: ReactNode } }).props ?? {};
    return collectText(props.children);
  }
  return "";
}

function findLanguage(node: ReactNode): string {
  if (!node) return "";
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findLanguage(child);
      if (found) return found;
    }
    return "";
  }
  if (typeof node === "object" && "props" in (node as never)) {
    const props = (node as { props?: { className?: string; children?: ReactNode } }).props ?? {};
    const match = /language-([\w-]+)/.exec(props.className ?? "");
    if (match?.[1]) return match[1];
    return findLanguage(props.children);
  }
  return "";
}

function CodeActions({ text, language }: { text: string; language: string }) {
  const [copied, setCopied] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const canPreview = PREVIEWABLE.test(language);

  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error("no clipboard");
      }
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {
        /* ignore */
      }
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };


  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 gap-1 px-2 text-xs"
        onClick={copy}
        aria-label="Salin kode"
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        {copied ? "Tersalin" : "Salin"}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 gap-1 px-2 text-xs"
        onClick={() => setShowCode(true)}
        aria-label="Lihat kode layar penuh"
      >
        <Code2 className="size-3.5" /> Lihat kode
      </Button>
      {canPreview ? (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-7 gap-1 px-2 text-xs"
          onClick={() => setShowPreview(true)}
          aria-label="Preview layar penuh"
        >
          <Play className="size-3.5" /> Preview
        </Button>
      ) : null}

      <Dialog open={showCode} onOpenChange={setShowCode}>
        <DialogContent className="h-[92vh] w-[96vw] max-w-none overflow-hidden p-4 sm:max-w-none">
          <DialogHeader>
            <DialogTitle className="text-base">Kode {language ? `(${language})` : ""}</DialogTitle>
          </DialogHeader>
          <div className="h-[78vh] overflow-auto">
            <CodeBlock code={text} language={language || "text"} />
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showPreview} onOpenChange={setShowPreview}>
        <DialogContent className="h-[92vh] w-[96vw] max-w-none overflow-hidden p-4 sm:max-w-none">
          <DialogHeader>
            <DialogTitle className="text-base">Preview kode</DialogTitle>
          </DialogHeader>
          <iframe
            title="Preview kode"
            sandbox="allow-scripts"
            srcDoc={text}
            className="h-[78vh] w-full rounded-lg border border-border bg-white"
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function RichPre({ children }: ComponentProps<"pre"> & { node?: unknown }) {
  const text = useMemo(() => collectText(children), [children]);
  const language = useMemo(() => findLanguage(children), [children]);

  return (
    <div className="my-4 overflow-hidden rounded-xl border border-border bg-muted/30">
      <div className="flex flex-wrap items-center justify-end gap-1 border-b border-border/60 bg-muted/50 px-2 py-1">
        <span className="mr-auto pl-1 text-xs text-muted-foreground">{language || "text"}</span>
        <CodeActions language={language} text={text} />
      </div>
      <div className="overflow-x-auto [&_pre]:!my-0 [&_pre]:!rounded-none [&_pre]:!border-0">
        <CodeBlock code={text} language={language || "text"} />
      </div>
    </div>
  );
}


const mathPlugins = {
  cjk,
  code,
  math: createMathPlugin({ singleDollarTextMath: true }),
  mermaid,
};

/** Normalize \( \) and \[ \] LaTeX delimiters to $ / $$ so KaTeX renders them. */
function normalizeMath(text: string) {
  return text
    .replace(/\\\[([\s\S]*?)\\\]/g, (_m, body: string) => `\n$$${body.trim()}$$\n`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_m, body: string) => `$${body.trim()}$`);
}

/** Assistant markdown with Shiki-highlighted code, rendered math, copy/view/preview actions. */
export function MarkdownMessage({ children }: { children: string }) {
  const content = useMemo(() => normalizeMath(children), [children]);
  return (
    <MessageResponse components={{ pre: RichPre }} plugins={mathPlugins}>
      {content}
    </MessageResponse>
  );
}
