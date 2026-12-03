import Link from "next/link";
import { Card } from "@/components/ui";

const services = [
  ["Auction discovery", "Browse published auctions and review schedules, lots and public documents.", "/auctions"],
  ["Vendor registration", "Register your organization and request participation in an open auction.", "/register"],
  ["Auction workspace", "Sign in to manage auctions, bids, EMD records or results for your role.", "/login"],
] as const;

export default function ServicesPage() {
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-12">
      <h1 className="text-3xl font-semibold">Auction services</h1>
      <div className="grid gap-4 sm:grid-cols-3">
        {services.map(([title, description, href]) => (
          <Card key={title} className="space-y-3">
            <h2 className="text-lg font-semibold"><Link className="text-teal-800 hover:underline" href={href}>{title}</Link></h2>
            <p className="text-sm text-slate-600">{description}</p>
          </Card>
        ))}
      </div>
    </main>
  );
}
