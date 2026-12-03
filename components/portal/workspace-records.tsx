import Link from "next/link";
import type { ReactNode } from "react";

import { Badge, Card, EmptyState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatAuctionTime } from "@/lib/auction-schedule";
import { requirePortalAccess } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { publicAuctionFileStatuses } from "@/services/auction-files";

function Records({ title, description, columns, rows, action }: {
  title: string; description: string; columns: readonly string[];
  rows: { id: string; cells: ReactNode[] }[]; action?: ReactNode;
}) {
  return (
    <section className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-2xl font-semibold">{title}</h1><p className="mt-2 text-sm text-slate-600">{description}</p></div>
        {action}
      </header>
      {rows.length ? (
        <Card className="overflow-x-auto p-0">
          <Table>
            <caption className="sr-only">{title}</caption>
            <TableHeader><TableRow>{columns.map((column) => <TableHead key={column} scope="col">{column}</TableHead>)}</TableRow></TableHeader>
            <TableBody>{rows.map(({ id, cells }) => <TableRow key={id}>{cells.map((cell, index) => (
              <TableCell key={columns[index]}>{cell ?? "—"}</TableCell>
            ))}</TableRow>)}</TableBody>
          </Table>
        </Card>
      ) : <EmptyState title="No records to display" description="Matching records will appear here as auction activity progresses." />}
    </section>
  );
}

const linkClass = "font-medium text-teal-800 underline-offset-4 hover:underline";
const clientOrganization = (userId: string) => ({
  type: "CLIENT" as const, isActive: true, users: { some: { userId } },
});

export async function ClientAuctionRecords({ drafts = false }: { drafts?: boolean }) {
  const user = await requirePortalAccess("client");
  const auctions = await prisma.auction.findMany({
    where: { clientOrganization: clientOrganization(user.id), status: drafts ? { in: ["DRAFT", "REJECTED"] } : undefined },
    select: { id: true, auctionNumber: true, title: true, type: true, status: true, scheduledStartAt: true, timezone: true, _count: { select: { items: true } } },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: 100,
  });
  return <Records title={drafts ? "Auction drafts" : "My auctions"} description={drafts ? "Resume drafts and review auctions returned for changes." : "Track the latest auctions for your client organizations."}
    action={<Link className={linkClass} href="/client/auctions/create">Create auction</Link>}
    columns={["Auction", "Type", "Status", "Starts", "Lots"]}
    rows={auctions.map((auction) => ({ id: auction.id, cells: [
      <Link key="auction" className={linkClass} href={`/client/auctions/${auction.id}`}>{auction.auctionNumber} · {auction.title}</Link>,
      auction.type, <Badge key="status" variant="neutral">{auction.status.replaceAll("_", " ")}</Badge>,
      formatAuctionTime(auction.scheduledStartAt, auction.timezone), auction._count.items,
    ] }))} />;
}

export async function ClientAwardRecords() {
  const user = await requirePortalAccess("client");
  const results = await prisma.auctionResult.findMany({
    where: { auction: { clientOrganization: clientOrganization(user.id) }, status: { in: ["DECLARED", "APPROVED"] } },
    select: {
      id: true, declaredAt: true, auction: { select: { id: true, title: true, timezone: true, currency: true } },
      auctionItem: { select: { lotNumber: true, name: true } }, winningVendor: { select: { displayName: true, legalName: true } },
      winningBid: { select: { amount: true } },
    },
    orderBy: [{ declaredAt: "desc" }, { id: "desc" }], take: 100,
  });
  return <Records title="Auction results" description="Review the latest declared lot awards for your organization."
    columns={["Auction", "Lot", "Winner", "Winning amount", "Declared"]}
    rows={results.map((result) => ({ id: result.id, cells: [
      <Link key="auction" className={linkClass} href={`/client/auctions/${result.auction.id}`}>{result.auction.title}</Link>,
      result.auctionItem && `${result.auctionItem.lotNumber} · ${result.auctionItem.name}`,
      result.winningVendor?.displayName ?? result.winningVendor?.legalName ?? "No winning bid",
      result.winningBid?.amount && `${result.auction.currency} ${result.winningBid.amount.toFixed(2)}`,
      result.declaredAt && formatAuctionTime(result.declaredAt, result.auction.timezone),
    ] }))} />;
}

export async function WorkspaceDocuments({ portal }: { portal: "client" | "vendor" | "admin" }) {
  const user = await requirePortalAccess(portal);
  const documents = await prisma.auctionDocument.findMany({
    where: portal === "client"
      ? { auction: { clientOrganization: clientOrganization(user.id) } }
      : portal === "vendor"
        ? { access: "PUBLIC", auction: { visibility: "PUBLIC", status: { in: [...publicAuctionFileStatuses] } } }
        : {},
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100,
    select: { id: true, name: true, fileName: true, type: true, access: true, auction: { select: { id: true, auctionNumber: true, title: true } } },
  });
  return <Records title="Auction documents" description={portal === "vendor" ? "Download documents published with public auctions." : "Browse the latest documents filed against auctions."}
    columns={["Document", "Auction", "Type", "Access"]}
    rows={documents.map((document) => ({ id: document.id, cells: [
      <a key="document" className={linkClass} href={`/api/auctions/${document.auction.id}/files/document/${document.id}`}>{document.fileName ?? document.name}</a>,
      `${document.auction.auctionNumber} · ${document.auction.title}`, document.type.replaceAll("_", " "), document.access,
    ] }))} />;
}

export async function WorkspaceProfile({ portal }: { portal: "client" | "vendor" }) {
  const actor = await requirePortalAccess(portal);
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: actor.id },
    select: { name: true, email: true, phone: true, designation: true,
      organizations: { where: { isPrimary: true }, take: 1, select: {
        organization: { select: { displayName: true, legalName: true, registrationReference: true, city: true } },
      } },
    },
  });
  const organization = user.organizations[0]?.organization;
  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <h1 className="text-2xl font-semibold">My profile</h1>
      <Card>
        <dl className="grid gap-6 sm:grid-cols-2">
          {[
            ["Full name", user.name], ["Work email", user.email], ["Phone", user.phone], ["Designation", user.designation],
            ["Organization", organization?.displayName ?? organization?.legalName], ["Registration reference", organization?.registrationReference],
            ["City", organization?.city],
          ].map(([label, value]) => <div key={label}><dt className="text-sm text-slate-600">{label}</dt><dd className="mt-1 break-words font-medium">{value ?? "—"}</dd></div>)}
        </dl>
      </Card>
      <Link className={linkClass} href="/change-password">Change password</Link>
    </section>
  );
}

export async function AdminClientRecords() {
  await requirePortalAccess("admin");
  const clients = await prisma.organization.findMany({
    where: { type: "CLIENT" }, orderBy: [{ legalName: "asc" }, { id: "asc" }], take: 100,
    select: { id: true, legalName: true, displayName: true, email: true, isActive: true, _count: { select: { users: true, clientAuctions: true } } },
  });
  return <Records title="Clients" description="Review client organizations, memberships and auction activity."
    columns={["Organization", "Email", "Status", "Members", "Auctions"]}
    rows={clients.map((client) => ({ id: client.id, cells: [client.displayName ?? client.legalName, client.email,
      <Badge key="status" variant={client.isActive ? "success" : "neutral"}>{client.isActive ? "Active" : "Inactive"}</Badge>,
      client._count.users, client._count.clientAuctions] }))} />;
}

export async function AdminAuctionActivity() {
  await requirePortalAccess("admin");
  const logs = await prisma.auditLog.findMany({
    where: { action: { in: ["LIVE_NOTICE_POSTED", "LIVE_NOTICE_CLEARED", "LIVE_LOTS_EXTENDED", "EMD_VERIFIED", "EMD_REJECTED", "EMD_REFUNDED", "AUCTION_PUBLISHED"] } },
    select: { id: true, action: true, entityId: true, entityType: true, createdAt: true, actor: { select: { name: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100,
  });
  return <Records title="Operations notifications" description="Review recent publication, live control, and EMD activity."
    columns={["Event", "Operator", "Recorded at", "Record"]}
    rows={logs.map((log) => ({ id: log.id, cells: [
      log.action.replaceAll("_", " "), log.actor?.name ?? "System", formatAuctionTime(log.createdAt, "Asia/Kolkata"),
      log.entityType === "AUCTION" ? <Link key="link" className={linkClass} href={`/admin/auctions/${log.entityId}`}>Auction</Link>
        : <Link key="link" className={linkClass} href="/admin/payments">EMD register</Link>,
    ] }))} />;
}
