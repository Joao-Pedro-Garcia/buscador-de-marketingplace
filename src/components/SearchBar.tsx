"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { IconSearch } from "./icons";

export function SearchBar({ initial = "", size = "md", autoFocus }: { initial?: string; size?: "md" | "lg"; autoFocus?: boolean }) {
  const [q, setQ] = useState(initial);
  const router = useRouter();
  useEffect(() => setQ(initial), [initial]);
  const lg = size === "lg";
  const valid = q.trim().length >= 2;
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) router.push(`/buscar?q=${encodeURIComponent(q.trim())}`);
      }}
      className={`group flex w-full items-center rounded-2xl border border-line bg-card transition-all focus-within:border-lime/70 focus-within:shadow-[0_0_0_4px_rgb(183_243_74/0.12)] ${lg ? "p-2" : "p-1"}`}
    >
      <IconSearch size={lg ? 22 : 17} className={`text-muted ${lg ? "ml-3" : "ml-2.5"}`} />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoFocus={autoFocus}
        enterKeyHint="search"
        maxLength={120}
        aria-label="Pesquisar produto"
        placeholder={lg ? "Pesquise qualquer produto… ex.: LEGO Red Bull Fórmula 1" : "Pesquisar produto…"}
        className={`min-w-0 flex-1 bg-transparent px-3 outline-none placeholder:text-muted/70 ${lg ? "py-3 text-lg" : "py-1.5 text-sm"}`}
      />
      <button
        type="submit"
        disabled={!valid}
        className={`shrink-0 rounded-xl bg-lime font-semibold text-bg transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40 ${lg ? "px-6 py-3" : "px-3.5 py-1.5 text-sm"}`}
      >
        Buscar
      </button>
    </form>
  );
}
