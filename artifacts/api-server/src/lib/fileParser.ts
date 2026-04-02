import mammoth from "mammoth";
import * as XLSX from "xlsx";
import AdmZip from "adm-zip";
import pdfParse from "pdf-parse/lib/pdf-parse.js";

export interface ParsedChunk {
  content: string;
  chunkIndex: number;
}

const CHUNK_SIZE = 800;
const CHUNK_OVERLAP = 100;

const MAX_ZIP_ENTRIES = 200;
const MAX_UNCOMPRESSED_BYTES = 500 * 1024 * 1024;

function chunkText(text: string): string[] {
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  const chunks: string[] = [];
  let start = 0;
  while (start < words.length) {
    const end = Math.min(start + CHUNK_SIZE, words.length);
    chunks.push(words.slice(start, end).join(" "));
    if (end === words.length) break;
    start = end - CHUNK_OVERLAP;
  }
  return chunks;
}

export async function parseDocx(buffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer });
  return result.value;
}

export async function parsePdf(buffer: Buffer): Promise<string> {
  const result = await pdfParse(buffer);
  return result.text;
}

export function parseXlsx(buffer: Buffer): string {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const lines: string[] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const csv = XLSX.utils.sheet_to_csv(sheet);
    lines.push(`[Sheet: ${sheetName}]`);
    lines.push(csv);
  }
  return lines.join("\n");
}

export interface ParsedFile {
  fileName: string;
  text: string;
}

export async function parseUploadedFile(
  buffer: Buffer,
  originalName: string,
): Promise<ParsedFile[]> {
  const ext = originalName.toLowerCase().split(".").pop();

  if (ext === "pdf") {
    const text = await parsePdf(buffer);
    return [{ fileName: originalName, text }];
  }

  if (ext === "docx") {
    const text = await parseDocx(buffer);
    return [{ fileName: originalName, text }];
  }

  if (ext === "xlsx" || ext === "xls") {
    const text = parseXlsx(buffer);
    return [{ fileName: originalName, text }];
  }

  if (ext === "zip") {
    const zip = new AdmZip(buffer);
    const entries = zip.getEntries();

    if (entries.length > MAX_ZIP_ENTRIES) {
      throw new Error(`ZIP contains too many entries (max ${MAX_ZIP_ENTRIES})`);
    }

    let totalUncompressed = 0;
    for (const entry of entries) {
      totalUncompressed += entry.header.size;
      if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
        throw new Error(
          `ZIP uncompressed size exceeds limit (max ${MAX_UNCOMPRESSED_BYTES / 1024 / 1024}MB)`,
        );
      }
    }

    const results: ParsedFile[] = [];
    for (const entry of entries) {
      if (entry.isDirectory) continue;
      const name = entry.name.toLowerCase();
      if (name.endsWith(".pdf")) {
        const buf = entry.getData();
        const text = await parsePdf(buf);
        results.push({ fileName: entry.name, text });
      } else if (name.endsWith(".docx")) {
        const buf = entry.getData();
        const text = await parseDocx(buf);
        results.push({ fileName: entry.name, text });
      } else if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
        const buf = entry.getData();
        const text = parseXlsx(buf);
        results.push({ fileName: entry.name, text });
      }
    }
    return results;
  }

  throw new Error(`Unsupported file type: ${ext}`);
}

export function createChunks(text: string): ParsedChunk[] {
  const parts = chunkText(text);
  return parts.map((content, chunkIndex) => ({ content, chunkIndex }));
}
