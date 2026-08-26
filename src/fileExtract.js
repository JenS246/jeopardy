const ACCEPTED_EXTENSIONS = new Set(["pdf", "docx", "txt", "md", "csv", "json"]);
export const FILE_ACCEPT = ".pdf,.docx,.txt,.md,.csv,.json";
export const MAX_FILES = 10;
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_TOTAL_CHARACTERS = 400000;

function extensionOf(name) {
  return name.toLowerCase().split(".").pop() || "";
}

function tidyText(text) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

async function extractPdf(file) {
  const pdfjs = import.meta.env.SSR ? await import("pdfjs-dist/legacy/build/pdf.mjs") : await import("pdfjs-dist");
  if (import.meta.env.SSR) globalThis.pdfjsWorker = await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs");
  else {
    const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  }
  const document = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = content.items.map((item) => item.str).join(" ").replace(/\s+/g, " ").trim();
    if (text) pages.push(`[Page ${pageNumber}]\n${text}`);
  }
  if (!pages.length) throw new Error("No readable text was found. This may be a scanned PDF that needs OCR.");
  return { text: pages.join("\n\n"), detail: `${document.numPages} page${document.numPages === 1 ? "" : "s"}` };
}

async function extractDocx(file) {
  const mammothModule = await import("mammoth/mammoth.browser.js");
  const mammoth = mammothModule.default || mammothModule;
  const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  const text = tidyText(result.value || "");
  if (!text) throw new Error("No readable text was found in this Word document.");
  return { text, detail: "Word document", warnings: result.messages?.map((message) => message.message).filter(Boolean) || [] };
}

async function extractPlain(file, extension) {
  let text = tidyText(await file.text());
  if (extension === "json") {
    try { text = JSON.stringify(JSON.parse(text), null, 2); }
    catch { throw new Error("This JSON file is not valid JSON."); }
  }
  if (!text) throw new Error("This file does not contain readable text.");
  return { text, detail: extension.toUpperCase() };
}

export async function extractFile(file) {
  const extension = extensionOf(file.name);
  if (!ACCEPTED_EXTENSIONS.has(extension)) throw new Error("Use a PDF, Word, TXT, Markdown, CSV, or JSON file.");
  if (file.size > MAX_FILE_BYTES) throw new Error("This file is larger than 15 MB.");
  const extracted = extension === "pdf" ? await extractPdf(file) : extension === "docx" ? await extractDocx(file) : await extractPlain(file, extension);
  const text = tidyText(extracted.text);
  return {
    id: crypto.randomUUID(), name: file.name, size: file.size, type: extension,
    text, detail: extracted.detail, warnings: extracted.warnings || [],
    characters: text.length, words: text.split(/\s+/).filter(Boolean).length,
  };
}

export function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
