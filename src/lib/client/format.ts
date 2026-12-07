const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const num = new Intl.NumberFormat("pt-BR");
const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });

export const fmtBRL = (n: number | null | undefined) => (n === null || n === undefined ? "—" : brl.format(n));
export const fmtNum = (n: number | null | undefined) => (n === null || n === undefined ? "—" : num.format(n));
export const fmtCompact = (n: number | null | undefined) => (n === null || n === undefined ? "—" : compact.format(n));
export const fmtPct = (r: number | null | undefined, digits = 0) => (r === null || r === undefined ? "—" : `${(r * 100).toFixed(digits)}%`);

export function fmtRelative(iso: string | null | undefined): string {
  if (!iso) return "nunca";
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 60) return "agora há pouco";
  if (d < 3600) return `há ${Math.floor(d / 60)} min`;
  if (d < 86400) return `há ${Math.floor(d / 3600)} h`;
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}

export function fmtDays(min: number | null, max: number | null): string | null {
  if (min === null && max === null) return null;
  if (min !== null && max !== null && min !== max) return `${min}–${max} dias`;
  const d = (max ?? min)!;
  return d === 1 ? "1 dia" : `até ${d} dias`;
}
