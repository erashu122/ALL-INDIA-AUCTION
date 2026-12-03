"use client";

import { usePathname } from "next/navigation";
import { PublicFooter } from "./public-footer";
import { PublicHeader } from "./public-header";
import { ThemeSwitch } from "./theme-switch";

type ApplicationShellProps = {
  children: React.ReactNode;
};

export function ApplicationShell({ children }: ApplicationShellProps) {
  const section = usePathname().split("/")[1];
  const isPortal = ["admin", "client", "vendor", "support"].includes(section);
  const isAccount = ["login", "register", "change-password", "forgot-password"].includes(section);
  const showPublicNavigation = !isPortal && !isAccount;

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--color-text)]">
      {showPublicNavigation && <PublicHeader />}
      {children}
      {showPublicNavigation && <PublicFooter />}
      {isAccount && <div className="fixed bottom-4 right-4 z-30"><ThemeSwitch /></div>}
    </div>
  );
}
