import { strFromU8, unzipSync } from "fflate";

export type IncomingFile = {
  filename?: string | undefined;
  mediaType?: string | undefined;
  url: string;
};

const MAX_CHARS = 60_000;

const TEXT_EXT =
  /\.(txt|md|markdown|csv|tsv|json|ya?ml|xml|html?|css|scss|js|jsx|ts|tsx|py|java|c|h|cpp|cs|go|rs|rb|php|swift|kt|sql|sh|bash|ini|toml|conf|log|srt|vtt)$/i;

export function isNativelySupported(mediaType?: string) {
  if (!mediaType) return false;
  return mediaType.startsWith("image/") || mediaType === "application/pdf";
}

function decodeDataUrl(url: string): Uint8Array | null {
  const match = /^data:([^;,]*)?(;base64)?,(.*)$/s.exec(url);
  if (!match) return null;
  const isBase64 = !!match[2];
  const payload = match[3] ?? "";
  if (!isBase64) {
    return new TextEncoder().encode(decodeURIComponent(payload));
  }
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function stripXml(xml: string) {
  return xml
    .replaceAll(/<w:p\b[^>]*\/>/g, "\n")
    .replaceAll(/<\/w:p>/g, "\n")
    .replaceAll(/<w:tab\b[^>]*\/>/g, "\t")
    .replaceAll(/<w:br\b[^>]*\/>/g, "\n")
    .replaceAll(/<[^>]+>/g, "")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll(/\n{3,}/g, "\n\n")
    .trim();
}

function extractDocx(bytes: Uint8Array) {
  const files = unzipSync(bytes);
  const doc = files["word/document.xml"];
  if (!doc) return "";
  return stripXml(strFromU8(doc));
}

function xmlTagValues(xml: string, tag: string) {
  const out: string[] = [];
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) out.push(m[1] ?? "");
  return out;
}

function extractXlsx(bytes: Uint8Array) {
  const files = unzipSync(bytes);
  const sharedRaw = files["xl/sharedStrings.xml"];
  const shared = sharedRaw
    ? xmlTagValues(strFromU8(sharedRaw), "si").map((si) =>
        xmlTagValues(si, "t").map(stripXml).join(""),
      )
    : [];

  const sheetNames = Object.keys(files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
    .sort();

  const chunks: string[] = [];
  for (const name of sheetNames.slice(0, 5)) {
    const xml = strFromU8(files[name]!);
    const rows = xmlTagValues(xml, "row");
    const lines: string[] = [];
    for (const row of rows.slice(0, 2000)) {
      const cells: string[] = [];
      const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>|<c\b([^>]*)\/>/g;
      let cm: RegExpExecArray | null;
      while ((cm = cellRe.exec(row))) {
        const attrs = cm[1] ?? cm[3] ?? "";
        const inner = cm[2] ?? "";
        const isShared = /t="s"/.test(attrs);
        const raw = xmlTagValues(inner, "v")[0] ?? "";
        if (isShared) {
          const idx = Number(raw);
          cells.push(shared[idx] ?? "");
        } else if (/t="inlineStr"/.test(attrs)) {
          cells.push(xmlTagValues(inner, "t").map(stripXml).join(""));
        } else {
          cells.push(stripXml(raw));
        }
      }
      lines.push(cells.join(","));
    }
    chunks.push(`# ${name.replace("xl/worksheets/", "").replace(".xml", "")}\n${lines.join("\n")}`);
  }
  return chunks.join("\n\n").trim();
}

/**
 * Extracts readable text from files the AI provider cannot ingest natively
 * (everything except images and PDFs). Returns null when unsupported.
 */
export function extractFileText(file: IncomingFile): string | null {
  const name = file.filename ?? "file";
  const mediaType = file.mediaType ?? "";
  const bytes = file.url.startsWith("data:") ? decodeDataUrl(file.url) : null;
  if (!bytes) return null;

  let text = "";
  try {
    if (
      mediaType ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      /\.docx$/i.test(name)
    ) {
      text = extractDocx(bytes);
    } else if (
      mediaType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      /\.xlsx$/i.test(name)
    ) {
      text = extractXlsx(bytes);
    } else if (
      mediaType.startsWith("text/") ||
      mediaType === "application/json" ||
      mediaType === "application/xml" ||
      mediaType === "application/csv" ||
      TEXT_EXT.test(name)
    ) {
      text = strFromU8(bytes);
    } else {
      return null;
    }
  } catch (error) {
    console.error("Gagal membaca file", { name, mediaType, error: String(error) });
    return null;
  }

  if (!text.trim()) return null;
  const truncated = text.length > MAX_CHARS;
  return `Isi file "${name}"${truncated ? " (dipotong)" : ""}:\n\n${text.slice(0, MAX_CHARS)}`;
}