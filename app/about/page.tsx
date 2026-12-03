import Link from "next/link";
import { Card } from "@/components/ui";

export default function AboutPage() {
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-12">
      <h1 className="text-3xl font-semibold">About E-Auction</h1>
      <p className="max-w-2xl text-slate-600">E-Auction connects client organizations and vendors through published auctions, lot-level bidding and declared results.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card><h2 className="text-lg font-semibold">Client organizations</h2><p className="mt-2 text-sm text-slate-600">Create auctions, attach documents, submit for approval and review lot awards.</p></Card>
        <Card><h2 className="text-lg font-semibold">Vendors</h2><p className="mt-2 text-sm text-slate-600">Find auctions, apply to participate, complete EMD where required and bid on approved lots.</p></Card>
      </div>
      <Link className="font-semibold text-teal-800 hover:underline" href="/auctions">Browse published auctions</Link>
    </main>
  );
}
