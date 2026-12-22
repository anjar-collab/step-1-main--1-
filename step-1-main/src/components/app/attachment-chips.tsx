import { usePromptInputAttachments } from "@/components/ai-elements/prompt-input";
import { Button } from "@/components/ui/button";
import { FileSpreadsheet, FileText, ImageIcon, Paperclip, X } from "lucide-react";
import { useEffect, useState } from "react";

function iconFor(mediaType?: string, filename?: string) {
  if (mediaType?.startsWith("image/")) return ImageIcon;
  if (mediaType === "application/pdf" || /\.pdf$/i.test(filename ?? "")) return FileText;
  if (/sheet|excel|csv/i.test(mediaType ?? "") || /\.(csv|xlsx?|tsv)$/i.test(filename ?? ""))
    return FileSpreadsheet;
  if (/word|text|json/i.test(mediaType ?? "")) return FileText;
  return Paperclip;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function Chip({
  id,
  url,
  filename,
  mediaType,
  onRemove,
}: {
  id: string;
  url: string;
  filename?: string | undefined;
  mediaType?: string | undefined;
  onRemove: (id: string) => void;
}) {
  const [size, setSize] = useState<number | null>(null);
  const Icon = iconFor(mediaType, filename);
  const isImage = mediaType?.startsWith("image/");

  useEffect(() => {
    let cancelled = false;
    void fetch(url)
      .then((r) => r.blob())
      .then((b) => {
        if (!cancelled) setSize(b.size);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [url]);

  return (
    <div className="flex max-w-[220px] items-center gap-2 rounded-lg border border-border bg-muted/40 px-2 py-1.5">
      {isImage ? (
        <img
          src={url}
          alt={filename ?? "Lampiran gambar"}
          className="size-8 shrink-0 rounded object-cover"
        />
      ) : (
        <span className="flex size-8 shrink-0 items-center justify-center rounded bg-background">
          <Icon className="size-4" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-medium">{filename ?? "file"}</span>
        <span className="block text-[10px] text-muted-foreground">
          {size === null ? "…" : formatSize(size)}
        </span>
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Hapus ${filename ?? "lampiran"}`}
        onClick={() => onRemove(id)}
      >
        <X className="size-3.5" />
      </Button>
    </div>
  );
}

export function AttachmentChips() {
  const attachments = usePromptInputAttachments();
  if (attachments.files.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2 px-3 pt-3">
      {attachments.files.map((file) => (
        <Chip
          key={file.id}
          id={file.id}
          url={file.url}
          filename={file.filename}
          mediaType={file.mediaType}
          onRemove={attachments.remove}
        />
      ))}
    </div>
  );
}