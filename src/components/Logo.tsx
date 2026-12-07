import Link from "next/link";

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="14" fill="#202633" />
      <circle cx="29" cy="29" r="15" fill="none" stroke="#B7F34A" strokeWidth="5" />
      <path d="M40 40l11 11" stroke="#B7F34A" strokeWidth="6" strokeLinecap="round" />
      <path d="M29 20v18M23 32l6 6 6-6" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  const lg = size === "lg";
  return (
    <Link href="/" className="inline-flex items-center gap-2.5 group" aria-label="PRICEHUNTER — início">
      <LogoMark size={lg ? 52 : 30} />
      <span className={`font-extrabold tracking-[0.08em] ${lg ? "text-3xl sm:text-4xl" : "text-[15px]"}`}>
        PRICE<span className="text-lime">HUNTER</span>
      </span>
    </Link>
  );
}
