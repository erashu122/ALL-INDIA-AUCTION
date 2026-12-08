import type { Metadata } from "next";
import { ApplicationShell } from "@/components/layout/application-shell";
import "./globals.css";

const bootstrapAppearance = `(() => {
  const root = document.documentElement;
  const apply = () => {
    try {
      const saved = localStorage.getItem("procurex-theme");
      root.dataset.appearance = saved === "light" || saved === "dark" ? saved : "system";
    } catch {
      root.dataset.appearance = "system";
    }
  };
  apply();
  window.addEventListener("storage", (event) => {
    if (event.key === "procurex-theme" || event.key === null) {
      apply();
      window.dispatchEvent(new Event("procurex-appearance"));
    }
  });
})();`;

export const metadata: Metadata = {
  title: { default: "Procurex Auction", template: "%s | Procurex Auction" },
  description: "Create industrial auctions, manage bidder participation and bid online by lot.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: bootstrapAppearance }} /></head>
      <body>
        <ApplicationShell>{children}</ApplicationShell>
      </body>
    </html>
  );
}
