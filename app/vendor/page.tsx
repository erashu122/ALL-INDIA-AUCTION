import { PortalDashboard } from "@/components/portal";
import { requirePortalAccess } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function VendorPage() {
  const user = await requirePortalAccess("vendor");

  const membership = await prisma.userOrganization.findFirst({
    where: {
      userId: user.id,
      organization: {
        type: "VENDOR",
        isActive: true,
      },
    },
    orderBy: {
      isPrimary: "desc",
    },
    select: {
      organizationId: true,
    },
  });

  const vendorOrganizationId = membership?.organizationId;

  const dashboardData = vendorOrganizationId
    ? await (async () => {
        const now = new Date();

        const [
          availableAuctions,
          upcomingAuctions,
          liveAuctions,
          activeBids,
          wonAuctions,
          pendingEmd,
        ] = await Promise.all([
          prisma.auction.count({
            where: {
              status: { in: ["PUBLISHED", "UPCOMING", "LIVE", "EXTENDED"] },
              scheduledEndAt: { gte: now },
              OR: [
                { visibility: "PUBLIC" },
                {
                  participations: {
                    some: {
                      vendorOrganizationId,
                    },
                  },
                },
              ],
            },
          }),
          prisma.auction.count({
            where: {
              status: { in: ["PUBLISHED", "UPCOMING"] },
              scheduledStartAt: { gt: now },
              OR: [
                { visibility: "PUBLIC" },
                {
                  participations: {
                    some: {
                      vendorOrganizationId,
                    },
                  },
                },
              ],
            },
          }),
          prisma.auction.count({
            where: {
              status: { in: ["LIVE", "EXTENDED"] },
              scheduledEndAt: { gte: now },
              OR: [
                { visibility: "PUBLIC" },
                {
                  participations: {
                    some: {
                      vendorOrganizationId,
                    },
                  },
                },
              ],
            },
          }),
          prisma.bid.count({
            where: {
              vendorOrganizationId,
              status: { in: ["SUBMITTED", "ACCEPTED"] },
              auction: {
                status: { in: ["LIVE", "EXTENDED"] },
              },
            },
          }),
          prisma.auctionResult.count({
            where: {
              winningVendorId: vendorOrganizationId,
              status: { in: ["DECLARED", "APPROVED"] },
            },
          }),
          prisma.emdRecord.count({
            where: {
              vendorOrganizationId,
              status: { in: ["PENDING", "SUBMITTED"] },
            },
          }),
        ]);

        return {
          availableAuctions,
          upcomingAuctions,
          liveAuctions,
          activeBids,
          wonAuctions,
          pendingEmd,
        };
      })()
    : null;

  return (
    <PortalDashboard
      portal="vendor"
      user={user}
      vendorDashboardData={dashboardData}
    />
  );
}
