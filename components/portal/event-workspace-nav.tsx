"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function EventWorkspaceNav({ links }: { links: readonly (readonly string[])[] }) {
  const pathname = usePathname();
  return <nav aria-label="Event operations" className="flex flex-wrap gap-1 bg-[var(--color-surface-muted)] p-2.5">
    {links.map(([href, label]) => {
      const active = pathname === href.split("#")[0];
      return <Link key={href} href={href} aria-current={active ? "page" : undefined}
        className={`rounded-lg px-3 py-2 text-sm font-medium ${active ? "bg-[var(--color-primary)] text-white" : "text-[var(--color-brand-text)] hover:bg-[var(--color-surface)] hover:underline"}`}>{label}</Link>;
    })}
  </nav>;
}
