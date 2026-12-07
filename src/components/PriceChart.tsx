import { fmtBRL } from "@/lib/client/format";

export interface PricePoint {
  price: number;
  at: string;
}

/** Gráfico de linha em degraus. Exige ≥ 2 registros reais; caso contrário informa a insuficiência. */
export function PriceChart({ points, height = 120 }: { points: PricePoint[]; height?: number }) {
  if (points.length < 2) {
    return (
      <p className="rounded-lg border border-dashed border-line p-3 text-xs text-muted">
        Histórico insuficiente: {points.length === 1 ? "1 registro" : "nenhum registro"}. Novos pontos são gravados a cada pesquisa em que o preço muda.
      </p>
    );
  }
  const W = 320, H = height, P = 6;
  const xs = points.map((p) => new Date(p.at).getTime());
  const ys = points.map((p) => p.price);
  const x0 = Math.min(...xs), x1 = Math.max(...xs, x0 + 1);
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  const yr = y1 - y0 || 1;
  const X = (t: number) => P + ((t - x0) / (x1 - x0)) * (W - 2 * P);
  const Y = (v: number) => H - P - ((v - y0) / yr) * (H - 2 * P);
  let d = `M${X(xs[0])},${Y(ys[0])}`;
  for (let i = 1; i < points.length; i++) d += ` H${X(xs[i])} V${Y(ys[i])}`;
  const minI = ys.indexOf(y0);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Histórico de preços: mínimo ${fmtBRL(y0)}, máximo ${fmtBRL(y1)}`}>
        <path d={d} fill="none" stroke="#B7F34A" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <circle cx={X(xs[minI])} cy={Y(y0)} r="3.5" fill="#B7F34A" />
        <circle cx={X(xs[xs.length - 1])} cy={Y(ys[ys.length - 1])} r="3" fill="#fff" />
      </svg>
      <figcaption className="mt-1 flex justify-between text-[11px] text-muted tabular">
        <span>mín {fmtBRL(y0)}</span>
        <span>{points.length} registros</span>
        <span>máx {fmtBRL(y1)}</span>
      </figcaption>
    </figure>
  );
}
