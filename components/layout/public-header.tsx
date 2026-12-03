import Link from "next/link";
import { MobileNavigation } from "./mobile-navigation";
import { PublicNavigation } from "./public-navigation";
import { ThemeSwitch } from "./theme-switch";

export function PublicHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-[var(--color-border)] bg-[var(--color-surface)]">
      <div className="mx-auto flex h-[72px] w-full max-w-[1280px] items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          aria-label="Go to homepage"
          className="flex shrink-0 items-center gap-2 text-base font-bold tracking-tight text-[var(--color-text)] sm:gap-3 sm:text-lg"
          href="/"
        >
          <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-lg bg-[var(--color-primary)]">
            <span className="grid h-4 w-4 grid-cols-2 gap-0.5">
              <span className="rounded-sm bg-[#fff]" /><span className="rounded-sm bg-white/55" />
              <span className="rounded-sm bg-white/55" /><span className="rounded-sm bg-[#fff]" />
            </span>
          </span>
          <span>Procurex<span className="hidden min-[375px]:inline"> Auction</span></span>
        </Link>
        <PublicNavigation />
        <div className="flex items-center gap-2 lg:gap-3">
          <ThemeSwitch />
          <Link
            className="hidden text-sm font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text)] lg:inline"
            href="/login"
          >
            Login
          </Link>
          <Link
            className="hidden h-10 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary)] px-4 text-sm font-medium text-white hover:bg-[var(--color-primary-strong)] lg:inline-flex"
            href="/register"
          >
            Register
          </Link>
          <MobileNavigation />
        </div>
      </div>
    </header>
  );
}
