import { DraftAuctionForm } from "@/components/portal";
import { requirePortalAccess } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function AdminCreateAuctionPage() {
  await requirePortalAccess("admin");
  const clientOrganizations = await prisma.organization.findMany({ where: { type: "CLIENT", isActive: true }, select: { id: true, displayName: true, legalName: true }, orderBy: { legalName: "asc" } });
  return <DraftAuctionForm portal="admin" clientOrganizations={clientOrganizations.map((organization) => ({ id: organization.id, name: organization.displayName ?? organization.legalName }))} />;
}
