import "server-only";

export class SourceError extends Error {
  constructor(
    public code:
      | "not_configured"
      | "auth"
      | "forbidden"
      | "rate_limited"
      | "budget_exceeded"
      | "timeout"
      | "network"
      | "upstream"
      | "bad_response",
    message: string,
    public status?: number,
    public retryAfterMs?: number,
  ) {
    super(message);
  }
}

export interface HttpOptions {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  retries?: number;
}

/** fetch com timeout, retry exponencial em erros transitórios (rede/5xx) e mapeamento de erros. */
export async function httpJson<T = unknown>(url: string, opts: HttpOptions = {}): Promise<{ status: number; data: T }> {
  const { method = "GET", headers = {}, body, timeoutMs = 9000, retries = 2 } = opts;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method,
        headers: { Accept: "application/json", "User-Agent": "PriceHunter/0.1 (+personal price comparator)", ...headers },
        body,
        signal: ctrl.signal,
        cache: "no-store",
      });
      clearTimeout(t);
      const text = await res.text();
      let data: unknown = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        if (res.ok) throw new SourceError("bad_response", "Resposta não-JSON da plataforma", res.status);
      }
      if (res.status === 429) {
        const ra = Number(res.headers.get("retry-after"));
        throw new SourceError("rate_limited", "Limite de requisições da plataforma atingido", 429, Number.isFinite(ra) && ra > 0 ? ra * 1000 : 60_000);
      }
      if (res.status === 401) throw new SourceError("auth", "Credencial inválida ou expirada", 401);
      if (res.status === 403) throw new SourceError("forbidden", extractMsg(data) ?? "Acesso negado pela plataforma", 403);
      if (res.status >= 500) throw new SourceError("upstream", `Plataforma respondeu ${res.status}`, res.status);
      if (!res.ok) throw new SourceError("upstream", extractMsg(data) ?? `HTTP ${res.status}`, res.status);
      return { status: res.status, data: data as T };
    } catch (e) {
      clearTimeout(t);
      const err =
        e instanceof SourceError
          ? e
          : (e as Error)?.name === "AbortError"
            ? new SourceError("timeout", `Sem resposta em ${timeoutMs / 1000}s`)
            : new SourceError("network", `Falha de rede: ${(e as Error)?.message ?? e}`);
      lastErr = err;
      const transient = err.code === "network" || err.code === "timeout" || err.code === "upstream";
      if (!transient || attempt === retries || (err.status && err.status < 500)) throw err;
      await new Promise((r) => setTimeout(r, 400 * 2 ** attempt + Math.random() * 200));
    }
  }
  throw lastErr;
}

function extractMsg(d: unknown): string | null {
  if (d && typeof d === "object") {
    const o = d as Record<string, unknown>;
    for (const k of ["message", "error_description", "error", "msg"]) if (typeof o[k] === "string") return o[k] as string;
  }
  return null;
}
