"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./Logo";
import { useStore, K, type SavedOffer } from "@/lib/client/store";
import type { Offer } from "@/lib/core/types";

const NONE: SavedOffer[] = [];
const NONE_O: Offer[] = [];

export function Header({ children }: { children?: React.ReactNode }) {
  const path = usePathname();
  const [fav] = useStore<SavedOffer[]>(K.favorites, NONE);
  const [cmp] = useStore<Offer[]>(K.compare, NONE_O);
  const link = (href: string, label: string, badge?: number) => (
    <Link
      href={href}
      className={`relative rounded-lg px-3 py-2 text-sm transition-colors ${path === href ? "text-fg bg-card" : "text-muted hover:text-fg"}`}
    >
      {label}
      {badge ? (
        <span className="ml-1.5 rounded-full bg-lime px-1.5 text-[11px] font-bold text-bg tabular">{badge}</span>
      ) : null}
    </Link>
  );
  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5">
        <div className="shrink-0">
          <Logo />
        </div>
        <div className="min-w-0 flex-1">{children}</div>
        <nav className="hidden items-center md:flex">
          {link("/comparar", "Comparar", cmp.length)}
          {link("/meus", "Meus itens", fav.length)}
          {link("/status", "Integrações")}
        </nav>
      </div>
      <nav className="flex justify-around border-t border-line/60 md:hidden">
        {link("/comparar", "Comparar", cmp.length)}
        {link("/meus", "Meus itens", fav.length)}
        {link("/status", "Integrações")}
      </nav>
    </header>
  );
}
