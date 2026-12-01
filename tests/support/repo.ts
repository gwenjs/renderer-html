import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export function readText(file: string): string {
  return readFileSync(path.join(root, file), "utf8");
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readJson(file: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readText(file));
  return isRecord(parsed) ? parsed : {};
}

export function section(manifest: Record<string, unknown>, field: string): Record<string, unknown> {
  const value = manifest[field];
  return isRecord(value) ? value : {};
}
