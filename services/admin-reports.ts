import { Prisma } from "@prisma/client";

import type { Permission } from "../types/permissions.ts";
import type { AuthenticatedUser } from "../types/auth.ts";
import { formatAuctionTime } from "../lib/auction-schedule.ts";
import { roleHasPermission } from "../lib/permissions.ts";
import { prisma } from "../lib/prisma.ts";

export const reports = {
  summary: { label: "Auction overview", columns: ["Auction", "Title", "Type", "Status", "Closes", "Lots", "Participants", "Bids", "Awarded lots"] },
  bids: { label: "Bid sequence", columns: ["Auction", "Lot", "Sequence", "Vendor", "Amount", "Status", "Submitted", "Bid reference", "Source"] },
  participants: { label: "Participation", columns: ["Auction", "Vendor", "Request status", "Eligibility", "EMD", "Submitted"] },
  standings: { label: "Lot standings", columns: ["Auction", "Lot", "Position", "Vendor", "Best unit bid", "Submitted"] },
  awards: { label: "Lot awards", columns: ["Auction", "Lot", "Winner", "Quantity", "Winning unit bid", "Lot value before tax", "Declared", "Status"] },
  emd: { label: "EMD register", columns: ["Auction", "Vendor", "Deposit", "Status", "Transfer reference", "Submitted", "Verified", "Refund reference", "Refund recorded at"] },
} as const;

export type AdminReport = keyof typeof reports;
export class ReportAccessError extends Error {}

function requireReportPermission(actor: AuthenticatedUser, permission: Permission) {
  if ((actor.role !== "ADMIN" && actor.role !== "SUPER_ADMIN") || actor.mustChangePassword || !roleHasPermission(actor.role, permission)) {
    throw new ReportAccessError("This report is restricted to authorized administrators.");
  }
}

export function parseReportView(value: unknown): AdminReport | undefined {
  return typeof value === "string" && Object.hasOwn(reports, value) ? value as AdminReport : undefined;
}

export function parseReportAuction(value: unknown) {
  return typeof value === "string" && /^[a-zA-Z\d_-]{1,100}$/.test(value) ? value : undefined;
}

export function reportPageIndex(value: unknown) {
  if (typeof value !== "string" || !/^\d{1,7}$/.test(value)) return 0;
  return Math.max(0, Number(value) - 1);
}

export async function listReportAuctions(actor: AuthenticatedUser) {
  requireReportPermission(actor, "REPORTS:VIEW");
  return prisma.auction.findMany({
    select: { id: true, auctionNumber: true, title: true },
    orderBy: [{ scheduledStartAt: "desc" }, { id: "desc" }],
  });
}

const auctionFields = { auctionNumber: true, timezone: true, currency: true } as const;
const vendorFields = { displayName: true, legalName: true } as const;
const lotFields = { lotNumber: true, name: true } as const;
const vendorName = (vendor: { displayName: string | null; legalName: string } | null) => vendor?.displayName ?? vendor?.legalName ?? "";
const amount = (value: { toFixed: (digits: number) => string } | null, currency: string) => value ? `${currency} ${value.toFixed(2)}` : "";
const date = (value: Date | null, timezone: string) => value ? formatAuctionTime(value, timezone) : "";
const lotName = (lot: { lotNumber: string; name: string } | null) => lot ? `${lot.lotNumber} · ${lot.name}` : "";

export async function getAdminReportRows(actor: AuthenticatedUser, report: AdminReport, options: {
  auctionId?: string; offset?: number; limit: number; export?: boolean;
}): Promise<string[][]> {
  requireReportPermission(actor, options.export ? "REPORTS:EXPORT" : "REPORTS:VIEW");
  if (report === "bids" || report === "standings") requireReportPermission(actor, options.export ? "BIDS:EXPORT" : "BIDS:VIEW");
  if (report === "emd") requireReportPermission(actor, options.export ? "PAYMENTS:EXPORT" : "PAYMENTS:VIEW");

  const { auctionId, offset: skip, limit: take } = options;
  switch (report) {
    case "summary": {
      const rows = await prisma.auction.findMany({
        where: { id: auctionId }, skip, take, orderBy: [{ scheduledStartAt: "desc" }, { id: "desc" }],
        select: {
          ...auctionFields, title: true, type: true, status: true, scheduledEndAt: true,
          _count: { select: { items: true, bids: true, participations: true,
            results: { where: { status: { in: ["DECLARED", "APPROVED"] }, winningVendorId: { not: null } } } } },
        },
      });
      return rows.map((row) => [
        row.auctionNumber, row.title, row.type, row.status, date(row.scheduledEndAt, row.timezone),
        String(row._count.items), String(row._count.participations), String(row._count.bids), String(row._count.results),
      ]);
    }
    case "bids": {
      const rows = await prisma.bid.findMany({
        where: { auctionId }, skip, take, orderBy: [{ submittedAt: "desc" }, { sequenceNumber: "desc" }, { id: "desc" }],
        select: {
          auction: { select: auctionFields }, auctionItem: { select: lotFields }, vendorOrganization: { select: vendorFields },
          amount: true, sequenceNumber: true, submittedAt: true, status: true, bidReference: true, isProxy: true,
        },
      });
      return rows.map((row) => [
        row.auction.auctionNumber, lotName(row.auctionItem), String(row.sequenceNumber), vendorName(row.vendorOrganization),
        amount(row.amount, row.auction.currency), row.status, date(row.submittedAt, row.auction.timezone), row.bidReference, row.isProxy ? "Proxy" : "Manual",
      ]);
    }
    case "participants": {
      const rows = await prisma.vendorParticipation.findMany({
        where: { auctionId }, skip, take, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          auction: { select: { ...auctionFields, emdRequired: true } }, vendorOrganization: { select: vendorFields },
          status: true, eligibilityStatus: true, submittedAt: true, emdRecords: { take: 1, select: { status: true } },
        },
      });
      return rows.map((row) => [
        row.auction.auctionNumber, vendorName(row.vendorOrganization), row.status, row.eligibilityStatus,
        row.emdRecords[0]?.status ?? (row.auction.emdRequired ? "PENDING" : "NOT_REQUIRED"), date(row.submittedAt, row.auction.timezone),
      ]);
    }
    case "standings": {
      const rows = await prisma.$queryRaw<{
        auctionNumber: string; lotNumber: string; lotName: string; position: bigint; vendor: string;
        amount: Prisma.Decimal; currency: string; timezone: string; submittedAt: Date;
      }[]>`
        WITH best_by_vendor AS (
          SELECT DISTINCT ON (i.id, b."vendorOrganizationId")
            i.id AS "lotId", i."lotNumber", i.name AS "lotName", a."auctionNumber", a.currency, a.timezone,
            a.type, b.amount, b."sequenceNumber", b."submittedAt",
            COALESCE(v."displayName", v."legalName") AS vendor
          FROM "Bid" b
          JOIN "AuctionItem" i ON i.id = b."auctionItemId" AND i."auctionId" = b."auctionId"
          JOIN "Auction" a ON a.id = b."auctionId"
          JOIN "Organization" v ON v.id = b."vendorOrganizationId"
          WHERE b.status IN ('SUBMITTED', 'ACCEPTED') AND b.amount IS NOT NULL
            AND a.type IN ('FORWARD', 'REVERSE')
            ${auctionId ? Prisma.sql`AND a.id = ${auctionId}` : Prisma.empty}
          ORDER BY i.id, b."vendorOrganizationId",
            CASE WHEN a.type = 'FORWARD' THEN b.amount END DESC,
            CASE WHEN a.type = 'REVERSE' THEN b.amount END ASC,
            b."sequenceNumber" ASC
        )
        SELECT "auctionNumber", "lotNumber", "lotName", vendor, amount, currency, timezone, "submittedAt",
          ROW_NUMBER() OVER (
            PARTITION BY "lotId"
            ORDER BY CASE WHEN type = 'FORWARD' THEN amount END DESC,
              CASE WHEN type = 'REVERSE' THEN amount END ASC, "sequenceNumber" ASC
          ) AS position
        FROM best_by_vendor
        ORDER BY "auctionNumber" DESC, "lotNumber", "lotId", position
        LIMIT ${take} OFFSET ${skip ?? 0}
      `;
      return rows.map((row) => [
        row.auctionNumber, `${row.lotNumber} · ${row.lotName}`, String(row.position), row.vendor,
        amount(row.amount, row.currency), date(row.submittedAt, row.timezone),
      ]);
    }
    case "awards": {
      const rows = await prisma.auctionResult.findMany({
        where: { auctionId, status: { in: ["DECLARED", "APPROVED"] } }, skip, take,
        orderBy: [{ declaredAt: "desc" }, { id: "desc" }],
        select: {
          auction: { select: auctionFields }, auctionItem: { select: { ...lotFields, quantity: true, unit: true } },
          winningVendor: { select: vendorFields }, winningBid: { select: { amount: true } }, declaredAt: true, status: true,
        },
      });
      return rows.map((row) => {
        const lot = row.auctionItem;
        const price = row.winningBid?.amount ?? null;
        return [
          row.auction.auctionNumber, lotName(lot), vendorName(row.winningVendor) || "No winning bid",
          lot ? `${lot.quantity} ${lot.unit}` : "", amount(price, row.auction.currency),
          amount(lot && price ? price.times(lot.quantity) : null, row.auction.currency),
          date(row.declaredAt, row.auction.timezone), row.status,
        ];
      });
    }
    case "emd": {
      const rows = await prisma.emdRecord.findMany({
        where: { auctionId, required: true }, skip, take, orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        select: {
          auction: { select: auctionFields }, vendorOrganization: { select: vendorFields },
          amount: true, currency: true, status: true, paymentReference: true, submittedAt: true, verifiedAt: true,
          paymentRecords: { where: { type: "EMD", status: "REFUNDED" }, orderBy: { recordedAt: "desc" }, take: 1,
            select: { referenceIdentifier: true, recordedAt: true } },
        },
      });
      return rows.map((row) => [
        row.auction.auctionNumber, vendorName(row.vendorOrganization), amount(row.amount, row.currency ?? row.auction.currency),
        row.status, row.paymentReference ?? "", date(row.submittedAt, row.auction.timezone), date(row.verifiedAt, row.auction.timezone),
        row.paymentRecords[0]?.referenceIdentifier ?? "", date(row.paymentRecords[0]?.recordedAt ?? null, row.auction.timezone),
      ]);
    }
  }
}

export function adminReportCsv(columns: readonly string[], rows: readonly (readonly string[])[]) {
  const escape = (value: string) => {
    const safe = /^[\u0000-\u0020]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return "\uFEFF" + [columns, ...rows].map((row) => row.map(escape).join(",")).join("\r\n") + "\r\n";
}
