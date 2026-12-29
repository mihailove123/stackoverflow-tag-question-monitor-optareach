import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export type ReviewState = "pending" | "reviewed" | "ignored";
export interface QueueItem {
  key: string;
  result: unknown;
  state: ReviewState;
  firstSeenAt: string;
}
interface QueueDocument { version: 1; items: QueueItem[] }

export function stableResultKey(result: unknown): string {
  // Hash the complete opaque provider object. No undocumented result fields are assumed.
  return createHash("sha256").update(canonicalJson(result)).digest("hex");
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export class ReviewStore {
  constructor(readonly filePath: string) {}

  async list(): Promise<QueueItem[]> {
    return (await this.load()).items;
  }

  async addResults(results: unknown[]): Promise<{ added: number; items: QueueItem[] }> {
    const document = await this.load();
    const known = new Set(document.items.map((item) => item.key));
    let added = 0;
    for (const result of results) {
      const key = stableResultKey(result);
      if (known.has(key)) continue;
      known.add(key);
      document.items.push({ key, result, state: "pending", firstSeenAt: new Date().toISOString() });
      added += 1;
    }
    await this.save(document);
    return { added, items: document.items };
  }

  async setState(key: string, state: ReviewState): Promise<QueueItem> {
    const document = await this.load();
    const matches = document.items.filter((candidate) => candidate.key === key || candidate.key.startsWith(key));
    if (matches.length === 0) throw new Error(`No queued item matches key '${key}'.`);
    if (matches.length > 1) throw new Error(`Key prefix '${key}' is ambiguous; use a longer prefix.`);
    const item = matches[0]!;
    item.state = state;
    await this.save(document);
    return item;
  }

  private async load(): Promise<QueueDocument> {
    try {
      const raw: unknown = JSON.parse(await readFile(this.filePath, "utf8"));
      if (typeof raw !== "object" || raw === null || !("version" in raw) || raw.version !== 1 || !("items" in raw) || !Array.isArray(raw.items)) {
        throw new Error(`Review queue at ${this.filePath} has an unsupported or invalid format.`);
      }
      return raw as QueueDocument;
    } catch (error) {
      if (isMissingFile(error)) return { version: 1, items: [] };
      throw error;
    }
  }

  private async save(document: QueueDocument): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.tmp`;
    await writeFile(temporary, `${JSON.stringify(document, null, 2)}\n`, { mode: 0o600 });
    await rename(temporary, this.filePath);
  }
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
