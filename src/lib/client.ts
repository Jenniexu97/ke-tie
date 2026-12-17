"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export async function deskFetch<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (response.status === 401) throw new Error("需要登录");
  if (!response.ok) throw new Error(data.error || "没有完成");
  return data as T;
}

export function useDeskAction() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function act(url: string, body?: unknown) {
    setPending(true);
    setError(null);
    try {
      const result = await deskFetch(url, body);
      router.refresh();
      return result;
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "没有完成";
      setError(message);
      return null;
    } finally {
      setPending(false);
    }
  }

  return { error, pending, act, setError };
}
