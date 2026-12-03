import { Button, Container, Input, Select } from "@/components/ui";

export function AuctionDiscoverySection() {
  return (
    <section aria-labelledby="auction-search-heading" className="pb-10 sm:pb-14">
      <Container size="wide">
        <div className="grid gap-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-sm)] lg:grid-cols-[0.45fr_1fr] lg:items-center lg:gap-7">
          <div>
            <h2 id="auction-search-heading" className="text-lg font-semibold">Find an auction</h2>
            <p className="mt-1 text-sm text-[var(--color-text-muted)]">Search published opportunities.</p>
          </div>
          <form action="/auctions" method="get" className="grid min-w-0 gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(8rem,0.5fr)_auto]">
            <Input name="q" aria-label="Auction number or title" placeholder="Auction number or title" />
            <Select name="type" aria-label="Auction type" defaultValue="">
              <option value="">All auction types</option>
              <option value="FORWARD">Forward</option>
              <option value="REVERSE">Reverse</option>
              <option value="RANK">Rank-based</option>
            </Select>
            <Button type="submit">Search auctions</Button>
          </form>
        </div>
      </Container>
    </section>
  );
}
