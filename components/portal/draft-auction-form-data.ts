import { formatAuctionTimeInput } from "@/lib/auction-schedule";
import type { getAuthorizedAuctionDraft } from "@/services/auction-drafts";
import type { DraftFormData } from "./draft-auction-form";

type AuthorizedDraft = NonNullable<
  Awaited<ReturnType<typeof getAuthorizedAuctionDraft>>
>;

export function toDraftFormData(
  auction: AuthorizedDraft,
  inheritBidStep = true,
): DraftFormData {
  return {
    id: auction.id,
    auctionNumber: auction.auctionNumber,
    title: auction.title,
    category: auction.category,
    description: auction.description,
    type: auction.type,
    status: auction.status,
    visibility: auction.visibility,
    participationType: auction.participationType,
    currency:
      auction.currency as DraftFormData["currency"],

    clientOrganizationId:
      auction.clientOrganizationId,

    clientOrganizationName:
      auction.clientOrganization.displayName ??
      auction.clientOrganization.legalName,

    scheduledStartAt:
      formatAuctionTimeInput(auction.scheduledStartAt, auction.timezone),

    scheduledEndAt:
      formatAuctionTimeInput(auction.scheduledEndAt, auction.timezone),

    timezone: auction.timezone,

    tenderNumber:
      auction.tenderNumber,

    location:
      auction.location,

    bidStepAmount:
      auction.bidStepAmount?.toString(),

    minimumBidValue:
      auction.minimumBidValue?.toString(),

    maximumBidValue:
      auction.maximumBidValue?.toString(),

    autoExtensionEnabled:
      auction.autoExtensionEnabled,

    extensionDurationMinutes:
      auction.extensionDurationMinutes,

    emdRequired:
      auction.emdRequired,
    gmbApprovalRequired: auction.gmbApprovalRequired,

    emdAmount:
      auction.emdAmount?.toString(),

    securityDepositRequirement:
      auction.securityDepositRequirement,

    updatedAt:
      auction.updatedAt.toISOString(),

    items: auction.items.map((item) => ({
      id: item.id,
      lotNumber: item.lotNumber,
      name: item.name,
      description: item.description,
      quantity: item.quantity.toString(),
      unit: item.unit,

      startingPrice:
        item.startingPrice?.toString(),

      bidStepAmount:
        item.bidStepAmount?.toString() ??
        (inheritBidStep && auction.type !== "RANK" ? auction.bidStepAmount?.toString() : undefined),

      gstApplicable:
        item.gstApplicable,

      gstRate:
        item.gstRate?.toString(),
    })),
  };
}
