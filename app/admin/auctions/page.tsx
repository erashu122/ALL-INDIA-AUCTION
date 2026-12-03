import Link from "next/link";
import type { Prisma } from "@prisma/client";

import { formatAuctionTime } from "@/lib/auction-schedule";
import { requireRole } from "@/lib/auth/access";
import { prisma } from "@/lib/prisma";
import { Badge, Button, Card, Input, Select } from "@/components/ui";
import { reportPageIndex } from "@/services/admin-reports";

const statusLabels: Record<string, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under Review",
  APPROVED: "Approved",
  PUBLISHED: "Published",
  UPCOMING: "Upcoming",
  LIVE: "Live",
  EXTENDED: "Extended",
  CLOSED: "Closed",
  RESULT_DECLARED: "Result Declared",
  COMPLETED: "Completed",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
  WITHDRAWN: "Withdrawn",
};

const typeLabels: Record<string, string> = {
  FORWARD: "Forward",
  REVERSE: "Reverse",
  RANK: "Rank",
};

export default async function AdminAuctionsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  await requireRole(["ADMIN", "SUPER_ADMIN"]);

  const filters = await searchParams;
  const query = typeof filters.q === "string" ? filters.q.trim().slice(0, 100) : "";
  const status = typeof filters.status === "string" && Object.hasOwn(statusLabels, filters.status) ? filters.status as keyof typeof import("@prisma/client").AuctionStatus : undefined;
  const page = reportPageIndex(filters.page);
  const where = {
    status,
    ...(query ? { OR: [{ auctionNumber: { contains: query, mode: "insensitive" } }, { title: { contains: query, mode: "insensitive" } }, { tenderNumber: { contains: query, mode: "insensitive" } }] } : {}),
  } satisfies Prisma.AuctionWhereInput;
  const [rows, stats, matching] = await Promise.all([prisma.auction.findMany({
    where, skip: page * 30, take: 31,
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      auctionNumber: true,
      tenderNumber: true,
      title: true,
      type: true,
      status: true,
      scheduledStartAt: true,
      scheduledEndAt: true,
      timezone: true,
      currency: true,
      clientOrganization: {
        select: {
          displayName: true,
          legalName: true,
        },
      },
      _count: {
          select: {
          items: true,
          participations: true,
          bids: true,
        },
      },
    },
  }), prisma.auction.groupBy({ by: ["status"], _count: { _all: true } }), prisma.auction.count({ where })]);
  const auctions = rows.slice(0, 30);
  const count = (statuses?: string[]) => stats.reduce((total, item) => total + (!statuses || statuses.includes(item.status) ? item._count._all : 0), 0);
  const pageHref = (index: number) => `/admin/auctions?${new URLSearchParams({ ...(query ? { q: query } : {}), ...(status ? { status } : {}), page: String(index + 1) })}`;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-teal-700">
            Platform operations
          </p>

          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950">
            Events
          </h1>

          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            Create, review, manage and monitor all auctions from one place.
          </p>
        </div>

        <Link href="/admin/auctions/create">
          <Button>Add Event</Button>
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <p className="text-sm text-slate-500">Total Auctions</p>
          <p className="mt-2 text-3xl font-semibold text-slate-950">
            {count()}
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-sm text-slate-500">Drafts</p>
          <p className="mt-2 text-3xl font-semibold text-slate-950">
            {count(["DRAFT"])}
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-sm text-slate-500">Under Review</p>
          <p className="mt-2 text-3xl font-semibold text-slate-950">
            {count(["SUBMITTED", "UNDER_REVIEW"])}
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-sm text-slate-500">Live / Upcoming</p>
          <p className="mt-2 text-3xl font-semibold text-slate-950">
            {count(["LIVE", "UPCOMING", "EXTENDED", "PUBLISHED"])}
          </p>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 px-6 py-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-950">
                All Auctions
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Every auction created on the platform appears here.
              </p>
            </div>

            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
              {matching} matching
            </span>
          </div>
        </div>

        <form action="/admin/auctions" className="grid gap-3 border-b border-[var(--color-border)] px-6 py-4 sm:grid-cols-[minmax(0,1fr)_12rem_auto]">
          <Input name="q" aria-label="Search event number or title" placeholder="Search event number, title or tender reference" defaultValue={query} />
          <Select name="status" aria-label="Event status" defaultValue={status ?? ""}><option value="">All statuses</option>
            {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
          <Button variant="outline" type="submit">Search</Button>
        </form>

        {auctions.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <div className="mx-auto max-w-md">
              <div className="text-lg font-semibold text-slate-900">
              {query || status ? "No events match your filters" : page > 0 ? "No events on this page" : "No events created yet"}
              </div>

              <p className="mt-2 text-sm text-slate-500">
                Create your first auction and it will appear here immediately.
              </p>

              <div className="mt-5">
                <Link href="/admin/auctions/create">
                <Button>Add First Event</Button>
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {auctions.map((auction) => {
              const organizationName =
                auction.clientOrganization.displayName ??
                auction.clientOrganization.legalName;

              return (
                <div
                  key={auction.id}
                  className="px-6 py-5 transition hover:bg-slate-50"
                >
                  <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-medium text-slate-500">
                          {auction.auctionNumber}
                        </span>

                        <Badge variant="warning">
                          {statusLabels[auction.status] ?? auction.status}
                        </Badge>

                        <Badge>
                          {typeLabels[auction.type] ?? auction.type}
                        </Badge>
                      </div>

                      <h3 className="mt-2 truncate text-lg font-semibold text-slate-950">
                        {auction.title}
                      </h3>

                      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-500">
                        <span>
                          Client:{" "}
                          <span className="font-medium text-slate-700">
                            {organizationName}
                          </span>
                        </span>

                        {auction.tenderNumber && (
                          <span>
                            Tender:{" "}
                            <span className="font-medium text-slate-700">
                              {auction.tenderNumber}
                            </span>
                          </span>
                        )}

                        <span>
                          Lots:{" "}
                          <span className="font-medium text-slate-700">
                            {auction._count.items}
                          </span>
                        </span>

                        <span>
                          Bids:{" "}
                          <span className="font-medium text-slate-700">
                            {auction._count.bids}
                          </span>
                        </span>

                        <span>
                          Participants:{" "}
                          <span className="font-medium text-slate-700">
                            {auction._count.participations}
                          </span>
                        </span>
                      </div>

                      <div className="mt-3 grid gap-1 text-xs text-slate-500 sm:grid-cols-2">
                        <span>
                          Start: {formatAuctionTime(auction.scheduledStartAt, auction.timezone)}
                        </span>

                        <span>
                          End: {formatAuctionTime(auction.scheduledEndAt, auction.timezone)}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 gap-2">
                      <Link href={`/admin/auctions/${auction.id}`}>
                          <Button variant="secondary">Open event</Button>
                      </Link>

                      {auction.status === "DRAFT" && (
                        <Link href={`/admin/auctions/${auction.id}/edit`}>
                          <Button>Edit</Button>
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
      {(page > 0 || rows.length > 30) && <nav className="flex gap-4 text-sm font-medium text-[var(--color-brand-text)]" aria-label="Event pages">
        {page > 0 && <Link href={pageHref(page - 1)}>Previous page</Link>}{rows.length > 30 && <Link href={pageHref(page + 1)}>Next page</Link>}
      </nav>}
    </div>
  );
}
