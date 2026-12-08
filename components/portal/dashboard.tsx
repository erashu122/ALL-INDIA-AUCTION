import Link from "next/link";

import {
  Button,
  Card,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import type { PortalKind } from "@/config/portals";
import { formatAuctionTime } from "@/lib/auction-schedule";
import { activeClientOrganization } from "@/lib/client-organization";
import { prisma } from "@/lib/prisma";
import type { AuthenticatedUser } from "@/types/auth";
import { getVendorDiscoverableAuctions, VendorParticipationError } from "@/services/vendor-participation";

type DashboardProps = {
  portal: Exclude<PortalKind, "support">;
  user: AuthenticatedUser;
  vendorDashboardData?: {
    availableAuctions: number;
    upcomingAuctions: number;
    liveAuctions: number;
    activeBids: number;
    wonAuctions: number;
    pendingEmd: number;
  } | null;
};

type DashboardMetric = {
  label: string;
  value: string;
  description: string;
  href?: string;
};

const dashboardContent = {
  client: {
    title: "Dashboard",
    intro:
      "Plan, publish, and oversee procurement events from one workspace.",
    action: {
      href: "/client/auctions/create",
      label: "Create new auction",
    },
    metrics: [
      "Total Auctions",
      "Drafts",
      "Upcoming Auctions",
      "Live Auctions",
      "Completed Auctions",
    ],
    table: ["Auction", "Client", "Status", "Schedule"],
    sideTitle: "Pending actions",
    sideDescription:
      "Approvals and preparation tasks will appear here when an auction needs attention.",
  },
  vendor: {
    title: "Dashboard",
    intro:
      "Find qualified opportunities and keep participation work moving with confidence.",
    action: {
      href: "/vendor/auctions",
      label: "Browse available auctions",
    },
    metrics: [
      "Available Auctions",
      "Upcoming Auctions",
      "Live Auctions",
      "My Active Bids",
      "Won Auctions",
      "Pending EMD / Payments",
    ],
    table: ["Auction", "Participation", "Schedule", "Next step"],
    sideTitle: "Auction reminders",
    sideDescription:
      "Important participation deadlines and live-event reminders will appear here.",
  },
  admin: {
    title: "Operations dashboard",
    intro:
      "A controlled view of platform activity, approvals, and auction operations.",
    action: {
      href: "/admin/auctions/create",
      label: "Create auction",
    },
    metrics: [
      "Total Clients",
      "Total Vendors",
      "Active Auctions",
      "Live Auctions",
      "Awaiting Approval",
      "Pending EMD",
    ],
    table: ["Auction", "Client", "Status", "Schedule"],
    sideTitle: "Quick actions",
    sideDescription:
      "Manage auctions, organizations, approvals, and operational workflows.",
  },
} as const;

const adminQuickActions = [
  ["Create Auction", "/admin/auctions/create"],
  ["Manage Auctions", "/admin/auctions"],
  ["Review Approvals", "/admin/approvals"],
  ["Manage Vendors", "/admin/vendors"],
  ["Manage Clients", "/admin/clients"],
] as const;

function formatStatus(status: string) {
  return status
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

const recentAuctionSelect = {
  id: true,
  auctionNumber: true,
  title: true,
  status: true,
  scheduledStartAt: true,
  scheduledEndAt: true,
  timezone: true,
  clientOrganization: { select: { displayName: true, legalName: true } },
} as const;

async function getClientDashboardData(userId: string) {
  const where = { clientOrganization: activeClientOrganization(userId) };
  const now = new Date();
  const [total, drafts, upcoming, live, completed, recentAuctions] = await Promise.all([
    prisma.auction.count({ where }),
    prisma.auction.count({ where: { ...where, status: { in: ["DRAFT", "REJECTED"] } } }),
    prisma.auction.count({ where: { ...where, status: { in: ["PUBLISHED", "UPCOMING"] }, scheduledStartAt: { gt: now } } }),
    prisma.auction.count({ where: { ...where, status: { in: ["LIVE", "EXTENDED"] }, scheduledEndAt: { gt: now } } }),
    prisma.auction.count({ where: { ...where, status: { in: ["CLOSED", "RESULT_DECLARED", "COMPLETED"] } } }),
    prisma.auction.findMany({ where, select: recentAuctionSelect, take: 8, orderBy: [{ updatedAt: "desc" }, { id: "desc" }] }),
  ]);
  const metrics: DashboardMetric[] = [
    { label: "Total Auctions", value: String(total), description: "Auctions for your client organizations", href: "/client/auctions" },
    { label: "Drafts", value: String(drafts), description: "Drafts and auctions returned for changes", href: "/client/drafts" },
    { label: "Upcoming Auctions", value: String(upcoming), description: "Published auctions scheduled to start" },
    { label: "Live Auctions", value: String(live), description: "Auctions currently open for bidding" },
    { label: "Completed Auctions", value: String(completed), description: "Closed auctions and declared results", href: "/client/results" },
  ];
  return { metrics, recentAuctions };
}

async function getAdminDashboardData() {
  const [
    totalClients,
    totalVendors,
    activeAuctions,
    liveAuctions,
    awaitingApproval,
    pendingEmd,
    recentAuctions,
  ] = await Promise.all([
    prisma.organization.count({
      where: {
        type: "CLIENT",
        isActive: true,
      },
    }),

    prisma.organization.count({
      where: {
        type: "VENDOR",
        isActive: true,
      },
    }),

    prisma.auction.count({
      where: {
        status: {
          in: ["PUBLISHED", "UPCOMING", "LIVE", "EXTENDED"],
        },
      },
    }),

    prisma.auction.count({
      where: {
        status: {
          in: ["LIVE", "EXTENDED"],
        },
      },
    }),

    prisma.auction.count({
      where: {
        status: {
          in: ["SUBMITTED", "UNDER_REVIEW"],
        },
      },
    }),

    prisma.emdRecord.count({
      where: {
        status: {
          in: ["PENDING", "SUBMITTED"],
        },
      },
    }),

    prisma.auction.findMany({
      take: 8,
      orderBy: {
        createdAt: "desc",
      },
      select: recentAuctionSelect,
    }),
  ]);

  const metrics: DashboardMetric[] = [
    {
      label: "Total Clients",
      value: totalClients.toLocaleString("en-IN"),
      description: "Active client organizations",
      href: "/admin/clients",
    },
    {
      label: "Total Vendors",
      value: totalVendors.toLocaleString("en-IN"),
      description: "Active vendor organizations",
      href: "/admin/vendors",
    },
    {
      label: "Active Auctions",
      value: activeAuctions.toLocaleString("en-IN"),
      description: "Published, upcoming and live auctions",
      href: "/admin/auctions",
    },
    {
      label: "Live Auctions",
      value: liveAuctions.toLocaleString("en-IN"),
      description: "Auctions currently open for bidding",
      href: "/admin/auctions",
    },
    {
      label: "Awaiting Approval",
      value: awaitingApproval.toLocaleString("en-IN"),
      description: "Auctions awaiting review",
      href: "/admin/approvals",
    },
    {
      label: "Pending EMD",
      value: pendingEmd.toLocaleString("en-IN"),
      description: "EMD records awaiting submission or verification",
      href: "/admin/payments",
    },
  ];

  return {
    metrics,
    recentAuctions,
  };
}

function MetricCard({ metric }: { metric: DashboardMetric }) {
  const content = (
    <Card className="h-full p-5 transition-shadow hover:shadow-md">
      <p className="text-sm font-medium text-[var(--color-text-muted)]">
        {metric.label}
      </p>

      <p className="mt-4 text-3xl font-semibold tracking-tight text-[var(--color-text)]">
        {metric.value}
      </p>

      <p className="mt-2 text-xs leading-5 text-[var(--color-text-muted)]">
        {metric.description}
      </p>
    </Card>
  );

  if (metric.href) {
    return (
      <Link
        href={metric.href}
        className="block rounded-[var(--radius-md)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {content}
      </Link>
    );
  }

  return content;
}

export async function PortalDashboard({
  portal,
  user,
  vendorDashboardData,
}: DashboardProps) {
  const content = dashboardContent[portal];
  const isAdmin = portal === "admin";

  const workspaceData = isAdmin ? await getAdminDashboardData()
    : portal === "client" ? await getClientDashboardData(user.id) : null;
  const vendorAuctions = portal === "vendor" && vendorDashboardData
    ? (await getVendorDiscoverableAuctions(user).catch((error: unknown) => {
      if (error instanceof VendorParticipationError) return [];
      throw error;
    })).slice(0, 8) : [];
  const vendorCounts = portal === "vendor" ? vendorDashboardData : null;
  const vendorMetrics = vendorCounts
    ? [
        {
          label: "Available Auctions",
          value: String(vendorCounts.availableAuctions),
          description: "Auctions visible to your organization",
        },
        {
          label: "Upcoming Auctions",
          value: String(vendorCounts.upcomingAuctions),
          description: "Published auctions scheduled to start",
        },
        {
          label: "Live Auctions",
          value: String(vendorCounts.liveAuctions),
          description: "Auctions currently in progress",
        },
        {
          label: "My Active Bids",
          value: String(vendorCounts.activeBids),
          description: "Submitted bids in live auctions",
        },
        {
          label: "Won Auctions",
          value: String(vendorCounts.wonAuctions),
          description: "Auction awards for your organization",
        },
        {
          label: "Pending EMD / Payments",
          value: String(vendorCounts.pendingEmd),
          description: "EMD records awaiting submission or verification",
        },
      ]
    : null;
  const metrics = workspaceData?.metrics ?? vendorMetrics;

  const quickActions = isAdmin ? adminQuickActions : [];

  return (
    <section className="mx-auto w-full max-w-7xl space-y-6">
      <div className="flex flex-col justify-between gap-5 border-b border-[var(--color-border)] pb-6 md:flex-row md:items-end">
        <div>
          <p className="text-sm font-medium text-[var(--color-brand-text)]">
            Welcome back, {user.name}
          </p>

          <h1 className="mt-1 text-2xl font-semibold text-[var(--color-text)] sm:text-3xl">
            {content.title}
          </h1>

          <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--color-text-muted)]">
            {content.intro}
          </p>
        </div>

        <Link href={content.action.href}>
          <Button>{content.action.label}</Button>
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {metrics
          ? metrics.map((metric) => (
              <MetricCard key={metric.label} metric={metric} />
            ))
          : content.metrics.map((metric) => (
              <Card className="p-5" key={metric}>
                <p className="text-sm font-medium text-[var(--color-text-muted)]">
                  {metric}
                </p>

                <p className="mt-4 text-3xl font-semibold text-[var(--color-text)]">
                  —
                </p>

                <p className="mt-2 text-xs leading-5 text-[var(--color-text-muted)]">
                  An active vendor organization is required.
                </p>
              </Card>
            ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="min-w-0 overflow-hidden p-0">
          <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold text-[var(--color-text)]">
                {portal === "vendor" ? "Available auctions" : "Recent auctions"}
              </h2>

              <p className="mt-1 text-sm text-[var(--color-text-muted)]">
                {portal === "vendor" ? "Assigned events and auctions accepting participation requests." : "Latest auction records in your workspace."}
              </p>
            </div>

              <Link
                href={`/${portal}/auctions`}
                className="text-sm font-medium text-[var(--color-brand-text)] hover:underline"
              >
                View all auctions
              </Link>
          </div>

          {workspaceData ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    {content.table.map((heading) => (
                      <TableHead key={heading}>{heading}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {workspaceData.recentAuctions.length > 0 ? (
                    workspaceData.recentAuctions.map((auction) => (
                      <TableRow key={auction.id}>
                        <TableCell>
                          <Link
                            href={`/${portal}/auctions/${auction.id}`}
                            className="font-medium text-[var(--color-brand-text)] hover:underline"
                          >
                            {auction.title}
                          </Link>

                          <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                            {auction.auctionNumber}
                          </p>
                        </TableCell>

                        <TableCell>
                          {auction.clientOrganization.displayName ||
                            auction.clientOrganization.legalName}
                        </TableCell>

                        <TableCell>
                          <span className="inline-flex rounded-full border border-[var(--color-border)] px-2.5 py-1 text-xs font-medium">
                            {formatStatus(auction.status)}
                          </span>
                        </TableCell>

                        <TableCell>
                          <p className="text-sm">
                            {formatAuctionTime(auction.scheduledStartAt, auction.timezone)}
                          </p>

                          <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                            Ends: {formatAuctionTime(auction.scheduledEndAt, auction.timezone)}
                          </p>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell
                        className="p-0"
                        colSpan={content.table.length}
                      >
                        <EmptyState
                          title="No auctions to show"
                          description="Create an auction to see its record here."
                        />
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          ) : vendorAuctions.length ? (
            <ul className="divide-y divide-[var(--color-border)] border-t border-[var(--color-border)]">
              {vendorAuctions.map((auction) => (
                <li className="px-5 py-3" key={auction.id}>
                  <Link className="font-medium text-[var(--color-brand-text)] hover:underline" href={`/vendor/auctions/${auction.id}`}>
                    {auction.auctionNumber} · {auction.title}
                  </Link>
                  <p className="mt-1 text-sm text-[var(--color-text-muted)]">
                    Starts {formatAuctionTime(auction.scheduledStartAt, auction.timezone)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title="No available auctions"
              description="Assigned events and open opportunities will appear here."
            />
          )}
        </Card>

        <div className="space-y-6">
          <Card>
            <h2 className="font-semibold text-[var(--color-text)]">
              {content.sideTitle}
            </h2>

            {quickActions.length > 0 ? (
              <div className="mt-4 grid gap-2">
                {quickActions.map(([label, href]) => (
                  <Link
                    className="rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 py-2.5 text-sm font-medium transition-colors hover:bg-[var(--color-surface-muted)]"
                    href={href}
                    key={href}
                  >
                    {label}
                  </Link>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm leading-6 text-[var(--color-text-muted)]">
                {content.sideDescription}
              </p>
            )}
          </Card>

          <Card>
            <h2 className="font-semibold text-[var(--color-text)]">
              Recent notifications
            </h2>

            <p className="mt-3 text-sm leading-6 text-[var(--color-text-muted)]">
              No notifications are available yet.
            </p>
          </Card>
        </div>
      </div>
    </section>
  );
}
