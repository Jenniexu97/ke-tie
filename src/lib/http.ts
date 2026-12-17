import { requireIdentity, type VerifiedIdentity } from "../../cursor/identity";

export type Lane = "production" | "preview";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function laneOf(identity: VerifiedIdentity): Lane {
  return identity.stage === "preview" ? "preview" : "production";
}

const PRIVATE = { "cache-control": "private, no-store" };

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: PRIVATE });
}

export function fail(error: unknown): Response {
  if (error instanceof HttpError) return json({ error: error.message }, error.status);
  console.error(error instanceof Error ? error.message : "desk error");
  return json({ error: "班表暂时处理不了" }, 500);
}

export function refuseCrossSite(request: Request): Response | null {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;
  const site = request.headers.get("sec-fetch-site");
  if (site) {
    if (site === "same-origin" || site === "none") return null;
    return json({ error: "已拒绝跨站请求" }, 403);
  }
  const origin = request.headers.get("origin");
  if (origin && origin !== "null") return null;
  return json({ error: "缺少来源，已拒绝" }, 403);
}

export async function guard(request: Request): Promise<{ identity: VerifiedIdentity; lane: Lane } | Response> {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  return { identity, lane: laneOf(identity) };
}

export async function readJson(request: Request): Promise<unknown> {
  const raw = await request.text();
  if (raw.length > 80_000) throw new HttpError(413, "内容太长");
  if (!raw) return {};
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new HttpError(400, "请求不是 JSON");
  }
}

export function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

export function textOf(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function boolOf(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function uuidOf(value: unknown): string {
  const text = textOf(value);
  if (!UUID.test(text)) throw new HttpError(400, "编号不对");
  return text;
}
