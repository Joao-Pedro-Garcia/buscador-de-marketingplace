"use client";
import { activeFilterCount, DEFAULT_FILTERS, type Filters } from "@/lib/core/engine";
import type { SourceId } from "@/lib/core/types";
import { SOURCE_LABEL } from "@/lib/core/types";
import { IconX } from "./icons";

const COUNTRY: Record<string, string> = { BR: "Brasil", CN: "China", US: "EUA", HK: "Hong Kong" };

export function FiltersPanel({
  f,
  set,
  sources,
  countries,
  onClose,
}: {
  f: Filters;
  set(f: Filters): void;
  sources: SourceId[];
  countries: string[];
  onClose?(): void;
}) {
  const up = <K extends keyof Filters>(k: K, v: Filters[K]) => set({ ...f, [k]: v });
  const n = activeFilterCount(f);
  const numOrNull = (s: string) => (s === "" ? null : Math.max(0, Number(s)));

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold">
          Filtros {n > 0 && <span className="ml-1 rounded-full bg-lime px-1.5 text-[11px] font-bold text-bg">{n}</span>}
        </h2>
        <div className="flex items-center gap-2">
          <button onClick={() => set(DEFAULT_FILTERS)} disabled={n === 0} className="text-xs text-lime disabled:text-muted/50">
            Limpar todos
          </button>
          {onClose && (
            <button onClick={onClose} aria-label="Fechar filtros" className="grid size-8 place-items-center rounded-lg hover:bg-card-2">
              <IconX size={16} />
            </button>
          )}
        </div>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 text-sm">
        <Section title="Exibir">
          <Toggle label="Todas as ofertas" checked={n === 0} onChange={() => set(DEFAULT_FILTERS)} />
          <Toggle label="Somente vendedores confiáveis" hint="Classificação “Alta confiabilidade”" checked={f.trustedOnly} onChange={(v) => up("trustedOnly", v)} />
          <Toggle label="Somente lojas oficiais" checked={f.officialOnly} onChange={(v) => up("officialOnly", v)} />
          <Toggle label="Somente boa reputação" hint="Loja oficial ou reputação ≥ 75%" checked={f.goodReputationOnly} onChange={(v) => up("goodReputationOnly", v)} />
          <Toggle label="Frete grátis" checked={f.freeShippingOnly} onChange={(v) => up("freeShippingOnly", v)} />
          <Toggle label="Somente produtos novos" hint="Exige condição informada" checked={f.newOnly} onChange={(v) => up("newOnly", v)} />
          <Toggle label="Excluir patrocinados" hint="Quando identificável" checked={f.excludeSponsored} onChange={(v) => up("excludeSponsored", v)} />
        </Section>

        <Section title="Marketplaces">
          <div className="flex flex-wrap gap-1.5">
            {sources.map((s) => {
              const on = !f.sources || f.sources.includes(s);
              return (
                <button
                  key={s}
                  onClick={() => {
                    const cur = f.sources ?? sources;
                    const next = on ? cur.filter((x) => x !== s) : [...cur, s];
                    up("sources", next.length === sources.length ? null : next);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 text-xs ring-1 transition ${on ? "bg-lime/10 text-lime ring-lime/40" : "text-muted ring-line"}`}
                >
                  {SOURCE_LABEL[s]}
                </button>
              );
            })}
          </div>
        </Section>

        <Section title="Faixa de preço (R$)">
          <div className="flex items-center gap-2">
            <NumInput label="Mínimo" value={f.priceMin} onChange={(s) => up("priceMin", numOrNull(s))} />
            <span className="text-muted">–</span>
            <NumInput label="Máximo" value={f.priceMax} onChange={(s) => up("priceMax", numOrNull(s))} />
          </div>
          <Toggle label="Considerar frete (preço total)" hint="Exclui ofertas sem frete conhecido" checked={f.priceUsesTotal} onChange={(v) => up("priceUsesTotal", v)} />
        </Section>

        <Section title={`Avaliação mínima do produto${f.minRating ? `: ${f.minRating.toFixed(1)}★` : ""}`}>
          <Chips options={[null, 3, 4, 4.5, 4.8]} value={f.minRating} render={(v) => (v === null ? "Qualquer" : `${v}+`)} onChange={(v) => up("minRating", v)} />
        </Section>

        <Section title="Nota mínima do vendedor">
          <Chips options={[null, 50, 75, 90]} value={f.minSellerRating} render={(v) => (v === null ? "Qualquer" : `${v}%+`)} onChange={(v) => up("minSellerRating", v)} />
        </Section>

        <Section title="Quantidade mínima de vendas">
          <Chips options={[null, 10, 100, 1000, 10000]} value={f.minSold} render={(v) => (v === null ? "Qualquer" : `${v.toLocaleString("pt-BR")}+`)} onChange={(v) => up("minSold", v)} />
        </Section>

        <Section title="Prazo de entrega">
          <Chips options={[null, 3, 7, 15, 30]} value={f.maxDeliveryDays} render={(v) => (v === null ? "Qualquer" : `até ${v} dias`)} onChange={(v) => up("maxDeliveryDays", v)} />
          <p className="text-[11px] text-muted">Ao ativar, ofertas sem prazo informado ficam ocultas.</p>
        </Section>

        <Section title="País de origem">
          {countries.length ? (
            <div className="flex flex-wrap gap-1.5">
              {countries.map((c) => {
                const on = f.originCountries?.includes(c) ?? false;
                return (
                  <button
                    key={c}
                    onClick={() => {
                      const cur = f.originCountries ?? [];
                      const next = on ? cur.filter((x) => x !== c) : [...cur, c];
                      up("originCountries", next.length ? next : null);
                    }}
                    className={`rounded-lg px-2.5 py-1.5 text-xs ring-1 ${on ? "bg-lime/10 text-lime ring-lime/40" : "text-muted ring-line"}`}
                  >
                    {COUNTRY[c] ?? c}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-muted">Nenhuma oferta atual informa o país de origem.</p>
          )}
        </Section>

        <Section title="Contém o texto">
          <input
            value={f.text}
            onChange={(e) => up("text", e.target.value)}
            placeholder="ex.: original, 42206…"
            className="w-full rounded-lg border border-line bg-bg-2 px-3 py-2 text-sm outline-none focus:border-lime/60"
          />
        </Section>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{title}</legend>
      {children}
    </fieldset>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 py-0.5">
      <span>
        <span className="block text-fg/90">{label}</span>
        {hint && <span className="block text-[11px] text-muted">{hint}</span>}
      </span>
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full bg-card-2 transition peer-checked:bg-lime peer-focus-visible:ring-2 peer-focus-visible:ring-lime/50 after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-fg after:transition peer-checked:after:translate-x-4 peer-checked:after:bg-bg" />
    </label>
  );
}

function Chips<T extends number | null>({ options, value, render, onChange }: { options: T[]; value: T; render(v: T): string; onChange(v: T): void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={String(o)}
          onClick={() => onChange(o)}
          aria-pressed={value === o}
          className={`rounded-lg px-2.5 py-1.5 text-xs ring-1 transition ${value === o ? "bg-lime text-bg ring-lime" : "text-fg/80 ring-line hover:ring-muted"}`}
        >
          {render(o)}
        </button>
      ))}
    </div>
  );
}

function NumInput({ label, value, onChange }: { label: string; value: number | null; onChange(s: string): void }) {
  return (
    <input
      type="number"
      inputMode="decimal"
      min={0}
      aria-label={label}
      placeholder={label}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-lg border border-line bg-bg-2 px-3 py-2 text-sm tabular outline-none focus:border-lime/60"
    />
  );
}
