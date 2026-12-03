import { randomUUID } from "node:crypto";

import { Prisma } from "@prisma/client";

import {
  DEFAULT_AUCTION_TIME_ZONE,
  isAuctionTimeZone,
  parseAuctionLocalTime,
} from "../lib/auction-schedule.ts";
import { roleHasPermission } from "../lib/permissions.ts";
import { prisma } from "../lib/prisma.ts";
import type { AuthenticatedUser } from "../types/auth.ts";
import { lockAuction } from "./auction-live-state.ts";

export type DraftAuctionItemInput = {
  description?: string;
  gstApplicable?: boolean;
  gstRate?: number;
  lotNumber: string;
  name: string;
  quantity: number;
  startingPrice?: number;
  bidStepAmount?: number;
  unit: string;
};

export type DraftAuctionInput = {
  autoExtensionEnabled: boolean;
  bidStepAmount?: number;
  category: string;
  clientOrganizationId?: string;
  currency: "INR" | "USD" | "EUR" | "GBP";
  description?: string;
  emdAmount?: number;
  emdRequired: boolean;
  gmbApprovalRequired?: boolean;
  vendorDocumentRequired?: boolean;
  endAt: Date;
  extensionDurationMinutes?: number;
  items: readonly DraftAuctionItemInput[];
  location?: string;
  maximumBidValue?: number;
  minimumBidValue?: number;
  participationType: "OPEN" | "RESTRICTED";
  scheduledStartAt: Date;
  securityDepositRequirement?: string;
  tenderNumber?: string;
  termsAndConditions?: string;
  timezone: string;
  title: string;
  type: "FORWARD" | "REVERSE" | "RANK";
  updatedAt?: Date;
  visibility: "PUBLIC" | "PRIVATE";
  vendorRequirements?: string;
};

export type DraftValidationResult =
  | { data: DraftAuctionInput; success: true }
  | { errors: Record<string, string>; success: false };

export class AuctionDraftError extends Error {}

const directionForType = {
  FORWARD: "UPWARD",
  REVERSE: "DOWNWARD",
  RANK: "RANK_BASED",
} as const;

function clean(value: string | undefined) {
  const result = value?.trim();
  return result || undefined;
}

function parseOptionalMoney(
  value: string | undefined,
  field: string,
  errors: Record<string, string>,
) {
  const raw = clean(value);

  if (!raw) return undefined;

  const amount = Number(raw);

  if (!Number.isFinite(amount) || amount < 0) {
    errors[field] = "Enter a valid non-negative amount.";
    return undefined;
  }

  return amount;
}

function parseBoolean(value: unknown) {
  return value === true || value === "true" || value === "on";
}

function parseGstRate(
  value: unknown,
  field: string,
  errors: Record<string, string>,
) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const rate = Number(value);

  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    errors[field] = "GST rate must be between 0 and 100.";
    return undefined;
  }

  return rate;
}

export function validateDraftAuctionInput(
  values: Record<string, string | undefined>,
): DraftValidationResult {
  const errors: Record<string, string> = {};

  const title = clean(values.title);
  const category = clean(values.category);
  const type = values.type as DraftAuctionInput["type"];
  const currency = values.currency as DraftAuctionInput["currency"];
  const visibility = values.visibility as DraftAuctionInput["visibility"];
  const participationType =
    values.participationType as DraftAuctionInput["participationType"];

  const timezone = clean(values.timezone) ?? DEFAULT_AUCTION_TIME_ZONE;
  const validTimezone = isAuctionTimeZone(timezone);
  const scheduledStartAt = validTimezone ? parseAuctionLocalTime(values.scheduledStartAt, timezone) : undefined;
  const endAt = validTimezone ? parseAuctionLocalTime(values.endAt, timezone) : undefined;

  const itemName = clean(values.itemName);
  const itemUnit = clean(values.itemUnit);
  const lotNumber = clean(values.lotNumber) ?? "1";
  const quantity = Number(values.itemQuantity);

  if (!title) errors.title = "Enter an auction title.";
  if (!category) errors.category = "Enter an auction category.";

  if (!(["FORWARD", "REVERSE", "RANK"] as const).includes(type)) {
    errors.type = "Select a valid auction type.";
  }

  if (!(["INR", "USD", "EUR", "GBP"] as const).includes(currency)) {
    errors.currency = "Select a valid currency.";
  }

  if (!(["PUBLIC", "PRIVATE"] as const).includes(visibility)) {
    errors.visibility = "Select a valid visibility.";
  }

  if (!(["OPEN", "RESTRICTED"] as const).includes(participationType)) {
    errors.participationType = "Select a valid participation type.";
  }

  if (!validTimezone) {
    errors.timezone = "Enter a time zone such as Asia/Kolkata or America/New_York.";
  }

  if (validTimezone && !scheduledStartAt) {
    errors.scheduledStartAt = "Choose a start time that occurs exactly once in this time zone.";
  }

  if (validTimezone && !endAt) {
    errors.endAt = "Choose an end time that occurs exactly once in this time zone.";
  }

  if (scheduledStartAt && endAt && endAt <= scheduledStartAt) {
    errors.endAt = "End time must be after start time.";
  }

  if (!itemName) {
    errors.itemName = "Add at least one item name.";
  }

  if (!itemUnit) {
    errors.itemUnit = "Enter an item unit.";
  }

  if (!Number.isFinite(quantity) || quantity <= 0) {
    errors.itemQuantity = "Enter a quantity greater than zero.";
  }

  const bidStepAmount = parseOptionalMoney(
    values.bidStepAmount,
    "bidStepAmount",
    errors,
  );

  const minimumBidValue = parseOptionalMoney(
    values.minimumBidValue,
    "minimumBidValue",
    errors,
  );

  const maximumBidValue = parseOptionalMoney(
    values.maximumBidValue,
    "maximumBidValue",
    errors,
  );

  const itemStartingPrice = parseOptionalMoney(
    values.itemStartingPrice,
    "itemStartingPrice",
    errors,
  );

  const emdRequired = type === "FORWARD" && values.emdRequired === "on";
  const emdAmount = emdRequired ? parseOptionalMoney(values.emdAmount, "emdAmount", errors) : undefined;
  const autoExtensionEnabled = values.autoExtensionEnabled === "on";

  const extensionDuration = clean(values.extensionDurationMinutes);

  const extensionDurationMinutes = extensionDuration
    ? Number(extensionDuration)
    : undefined;

  const updatedAt = clean(values.updatedAt)
    ? new Date(values.updatedAt!)
    : undefined;

  if (
    type !== "RANK" &&
    (bidStepAmount === undefined || bidStepAmount <= 0)
  ) {
    errors.bidStepAmount =
      "Enter a positive bid increment or decrement.";
  }

  if (
    minimumBidValue !== undefined &&
    maximumBidValue !== undefined &&
    minimumBidValue > maximumBidValue
  ) {
    errors.maximumBidValue =
      "Maximum value must be greater than or equal to minimum value.";
  }

  if (
    emdRequired &&
    (emdAmount === undefined || emdAmount <= 0)
  ) {
    errors.emdAmount = "Enter a positive EMD amount.";
  }

  if (
    autoExtensionEnabled &&
    (!Number.isInteger(extensionDurationMinutes) ||
      (extensionDurationMinutes ?? 0) <= 0)
  ) {
    errors.extensionDurationMinutes =
      "Enter a positive extension duration.";
  }

  if (updatedAt && Number.isNaN(updatedAt.getTime())) {
    errors.updatedAt =
      "This draft is no longer current. Refresh the page and try again.";
  }

  if (!scheduledStartAt || !endAt || Object.keys(errors).length) {
    return {
      errors,
      success: false,
    };
  }

  return {
    success: true,
    data: {
      autoExtensionEnabled,
      bidStepAmount,
      category: category!,
      clientOrganizationId: clean(values.clientOrganizationId),
      currency,
      description: clean(values.description),
      emdAmount,
      emdRequired,
      endAt,
      extensionDurationMinutes,
      items: [
        {
          description: clean(values.itemDescription),
          gstApplicable: false,
          lotNumber,
          name: itemName!,
          quantity,
          startingPrice: itemStartingPrice,
          unit: itemUnit!,
        },
      ],
      location: clean(values.location),
      maximumBidValue,
      minimumBidValue,
      participationType,
      scheduledStartAt,
      securityDepositRequirement: clean(
        values.securityDepositRequirement,
      ),
      tenderNumber: clean(values.tenderNumber),
      termsAndConditions: clean(values.termsAndConditions),
      timezone,
      title: title!,
      type,
      updatedAt,
      visibility,
      vendorRequirements: clean(values.vendorRequirements),
    },
  };
}

export function validateDraftAuctionForm(
  values: Record<string, string | undefined>,
  eventOnly = false,
): DraftValidationResult {
  const base = validateDraftAuctionInput({
    ...values,
    itemName: "validation-placeholder",
    itemUnit: "unit",
    itemQuantity: "1",
  });

  if (!base.success) {
    return base;
  }
  if (eventOnly) return { success: true, data: { ...base.data, items: [] } };

  const lots = validateDraftLots(values.itemsPayload, base.data.type, base.data.bidStepAmount);
  if (!lots.success) return lots;
  return {
    success: true,
    data: { ...base.data, bidStepAmount: lots.data[0]?.bidStepAmount ?? base.data.bidStepAmount, items: lots.data },
  };
}

export function validateDraftLots(payload: string | undefined, type: DraftAuctionInput["type"], defaultBidStep?: number):
  { data: DraftAuctionItemInput[]; success: true } | { errors: Record<string, string>; success: false } {
  const errors: Record<string, string> = {};

  let rawItems: unknown;

  try {
    rawItems = JSON.parse(payload ?? "[]");
  } catch {
    errors.items = "Lot information is invalid.";
  }

  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    errors.items = "Add at least one lot.";
  }

  const items = Array.isArray(rawItems)
    ? rawItems.map((item, index) => {
        const record =
          item && typeof item === "object"
            ? (item as Record<string, unknown>)
            : {};

        const lotNumber =
          typeof record.lotNumber === "string"
            ? record.lotNumber.trim()
            : "";

        const name =
          typeof record.name === "string"
            ? record.name.trim()
            : "";

        const unit =
          typeof record.unit === "string"
            ? record.unit.trim()
            : "";

        const quantity = Number(record.quantity);

        const price =
          record.startingPrice === "" ||
          record.startingPrice === undefined ||
          record.startingPrice === null
            ? undefined
            : Number(record.startingPrice);

        const bidStep =
          record.bidStepAmount === "" ||
          record.bidStepAmount === undefined ||
          record.bidStepAmount === null
            ? undefined
            : Number(record.bidStepAmount);

        const gstApplicable = parseBoolean(
          record.gstApplicable,
        );

        const gstRate = parseGstRate(
          record.gstRate,
          `item-${index}-gstRate`,
          errors,
        );

        if (
          !lotNumber ||
          !name ||
          !unit ||
          !Number.isFinite(quantity) ||
          quantity <= 0 ||
          (price !== undefined &&
            (!Number.isFinite(price) || price < 0))
        ) {
          errors[`item-${index}`] =
            "Each lot needs a unique number, name, positive quantity, unit, and valid price.";
        }

        if (
          bidStep !== undefined &&
          (!Number.isFinite(bidStep) || bidStep <= 0)
        ) {
          errors[`item-${index}`] =
            "Bid increment/decrement must be positive.";
        }

        if (
          gstApplicable &&
          (gstRate === undefined || gstRate <= 0)
        ) {
          errors[`item-${index}`] =
            "Enter the GST rate when GST is applicable.";
        }

        if (
          !gstApplicable &&
          gstRate !== undefined &&
          gstRate !== 0
        ) {
          errors[`item-${index}`] =
            "GST rate must be empty or 0 when GST is not applicable.";
        }

        return {
          description:
            typeof record.description === "string" &&
            record.description.trim()
              ? record.description.trim()
              : undefined,
          gstApplicable,
          gstRate: gstApplicable ? gstRate : undefined,
          lotNumber,
          name,
          quantity,
          startingPrice: price,
          bidStepAmount: bidStep,
          unit,
        };
      })
    : [];

  if (
    new Set(items.map((item) => item.lotNumber)).size !==
    items.length
  ) {
    errors.items = "Lot numbers must be unique.";
  }

  const normalizedItems = items.map((item) => ({
    ...item,
    bidStepAmount:
      item.bidStepAmount ??
      (type !== "RANK"
        ? defaultBidStep
        : undefined),
  }));

  if (
    type !== "RANK" &&
    normalizedItems.some(
      (item) =>
        item.bidStepAmount === undefined ||
        item.bidStepAmount <= 0,
    )
  ) {
    errors.items =
      "Every lot must have a positive bid increment/decrement.";
  }

  if (Object.keys(errors).length) {
    return {
      errors,
      success: false,
    };
  }

  return { success: true, data: normalizedItems };
}

async function resolveClientOrganization(
  actor: AuthenticatedUser,
  requestedId?: string,
) {
  if (actor.role === "CLIENT") {
    const membership =
      await prisma.userOrganization.findFirst({
        where: {
          userId: actor.id,
          isPrimary: true,
          organization: {
            type: "CLIENT",
            isActive: true,
          },
        },
        select: {
          organizationId: true,
        },
      });

    if (!membership) {
      throw new AuctionDraftError(
        "Your client organization is unavailable.",
      );
    }

    return membership.organizationId;
  }

  if (!requestedId) {
    throw new AuctionDraftError(
      "Select a client organization.",
    );
  }

  const client = await prisma.organization.findFirst({
    where: {
      id: requestedId,
      type: "CLIENT",
      isActive: true,
    },
    select: {
      id: true,
    },
  });

  if (!client) {
    throw new AuctionDraftError(
      "Select a valid client organization.",
    );
  }

  return client.id;
}

async function actorCanAccessClientOrganization(
  actor: AuthenticatedUser,
  clientOrganizationId: string,
) {
  if (["ADMIN", "SUPER_ADMIN"].includes(actor.role)) {
    return roleHasPermission(actor.role, "AUCTIONS:VIEW");
  }

  if (
    actor.role !== "CLIENT" ||
    !roleHasPermission(actor.role, "AUCTIONS:VIEW")
  ) {
    return false;
  }

  const membership =
    await prisma.userOrganization.findFirst({
      where: {
        userId: actor.id,
        organizationId: clientOrganizationId,
        organization: {
          type: "CLIENT",
          isActive: true,
        },
      },
      select: {
        id: true,
      },
    });

  return Boolean(membership);
}

export async function getAuthorizedAuctionDraft(
  actor: AuthenticatedUser,
  auctionId: string,
) {
  const auction = await prisma.auction.findUnique({
    where: {
      id: auctionId,
    },
    select: {
      id: true,
      auctionNumber: true,
      title: true,
      category: true,
      description: true,
      termsAndConditions: true,
      vendorRequirements: true,
      type: true,
      status: true,
      visibility: true,
      participationType: true,
      bidDirection: true,
      currency: true,
      scheduledStartAt: true,
      scheduledEndAt: true,
      timezone: true,
      clientOrganizationId: true,
      createdById: true,
      createdAt: true,
      updatedAt: true,
      tenderNumber: true,
      location: true,
      bidStepAmount: true,
      minimumBidValue: true,
      maximumBidValue: true,
      autoExtensionEnabled: true,
      extensionDurationMinutes: true,
      emdRequired: true,
      emdAmount: true,
      emdCurrency: true,
      gmbApprovalRequired: true,
      vendorDocumentRequired: true,
      securityDepositRequirement: true,
      clientOrganization: {
        select: {
          displayName: true,
          legalName: true,
        },
      },
      items: {
        select: {
          id: true,
          lotNumber: true,
          name: true,
          description: true,
          quantity: true,
          unit: true,
          startingPrice: true,
          currency: true,
          bidStepAmount: true,
          gstApplicable: true,
          gstRate: true,
        },
        orderBy: {
          lotNumber: "asc",
        },
      },
    },
  });

  if (
    !auction ||
    !(await actorCanAccessClientOrganization(
      actor,
      auction.clientOrganizationId,
    ))
  ) {
    return null;
  }

  return auction;
}

function auctionNumber() {
  return `AUC-${new Date()
    .getUTCFullYear()}-${randomUUID()
    .replaceAll("-", "")
    .slice(0, 10)
    .toUpperCase()}`;
}

export async function createDraftAuction(
  actor: AuthenticatedUser,
  input: DraftAuctionInput,
  options: { newClientOrganizationName?: string } = {},
) {
  if (
    !roleHasPermission(actor.role, "AUCTIONS:CREATE") ||
    !["CLIENT", "ADMIN", "SUPER_ADMIN"].includes(
      actor.role,
    )
  ) {
    throw new AuctionDraftError(
      "You are not allowed to create auctions.",
    );
  }

  const newClientName = options.newClientOrganizationName?.trim();
  if (options.newClientOrganizationName !== undefined && (!newClientName || newClientName.length > 150)) {
    throw new AuctionDraftError("Enter a client organization name of up to 150 characters.");
  }
  if (newClientName && (actor.role === "CLIENT" || !roleHasPermission(actor.role, "CLIENTS:CREATE"))) {
    throw new AuctionDraftError("You are not allowed to add client organizations.");
  }
  const selectedClientId = newClientName ? undefined : await resolveClientOrganization(actor, input.clientOrganizationId);

  const emdRequired = input.type === "FORWARD" && input.emdRequired;
  const gmbApprovalRequired = roleHasPermission(actor.role, "AUCTIONS:APPROVE") ? input.gmbApprovalRequired ?? true : true;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        let clientOrganizationId = selectedClientId;
        if (newClientName) {
          await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`event-client:${newClientName.toLowerCase()}`}, 0))`;
          const existing = await tx.organization.findFirst({
            where: { type: "CLIENT", legalName: { equals: newClientName, mode: "insensitive" } }, select: { id: true },
          });
          if (existing) throw new AuctionDraftError("This client organization already exists. Refresh and select the existing organization.");
          const organization = await tx.organization.create({
            data: { type: "CLIENT", legalName: newClientName, isActive: true }, select: { id: true },
          });
          clientOrganizationId = organization.id;
          await tx.auditLog.create({ data: {
            actorUserId: actor.id, action: "CLIENT_ORGANIZATION_CREATED", entityType: "ORGANIZATION", entityId: organization.id,
            newValue: { legalName: newClientName },
          } });
        }
        if (!clientOrganizationId) throw new AuctionDraftError("Select a client organization.");
        const created = await tx.auction.create({
          data: {
            auctionNumber: auctionNumber(),
            title: input.title,
            category: input.category,
            description: input.description,
            termsAndConditions:
              input.termsAndConditions,
            vendorRequirements:
              input.vendorRequirements,
            tenderNumber: input.tenderNumber,

            type: input.type,
            status: "DRAFT",
            visibility: input.visibility,
            participationType:
              input.participationType,

            bidDirection:
              directionForType[input.type],

            clientOrganizationId,
            location: input.location,
            timezone: input.timezone,

            scheduledStartAt:
              input.scheduledStartAt,
            scheduledEndAt: input.endAt,

            currency: input.currency,

            bidStepAmount:
              input.bidStepAmount,
            minimumBidValue:
              input.minimumBidValue,
            maximumBidValue:
              input.maximumBidValue,

            autoExtensionEnabled:
              input.autoExtensionEnabled,
            extensionDurationMinutes:
              input.extensionDurationMinutes,

            emdRequired,
            emdAmount: emdRequired ? input.emdAmount : undefined,
            emdCurrency: emdRequired ? input.currency : undefined,
            securityDepositRequirement: emdRequired ? input.securityDepositRequirement : undefined,
            gmbApprovalRequired,
            vendorDocumentRequired: input.type === "FORWARD" && (input.vendorDocumentRequired ?? false),

            createdById: actor.id,

            items: {
              create: input.items.map((item) => draftLotData(item, input.currency)),
            },
          },

          select: {
            id: true,
            auctionNumber: true,
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: actor.id,
            action: "AUCTION_DRAFT_CREATED",
            entityType: "AUCTION",
            entityId: created.id,
            newValue: {
              auctionNumber:
                created.auctionNumber,
              status: "DRAFT",
              itemCount:
                input.items.length,
            },
          },
        });

        return created;
      });
    } catch (error) {
      if (
        error instanceof
          Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002" &&
        attempt < 2
      ) {
        continue;
      }

      throw error;
    }
  }

  throw new AuctionDraftError(
    "Unable to allocate an auction number.",
  );
}

export async function updateDraftAuction(
  actor: AuthenticatedUser,
  auctionId: string,
  input: DraftAuctionInput,
  options: { preserveItems?: boolean } = {},
) {
  if (
    !roleHasPermission(actor.role, "AUCTIONS:UPDATE") ||
    !["CLIENT", "ADMIN", "SUPER_ADMIN"].includes(
      actor.role,
    )
  ) {
    throw new AuctionDraftError(
      "You are not allowed to update auctions.",
    );
  }

  const existing = await prisma.auction.findUnique({
    where: {
      id: auctionId,
    },
    select: {
      id: true,
      auctionNumber: true,
      clientOrganizationId: true,
      status: true,
      updatedAt: true,
    },
  });

  if (
    !existing ||
    existing.status !== "DRAFT"
  ) {
    throw new AuctionDraftError(
      "Only existing draft auctions can be updated.",
    );
  }

  const clientOrganizationId =
    await resolveClientOrganization(
      actor,
      input.clientOrganizationId,
    );

  if (
    actor.role === "CLIENT" &&
    existing.clientOrganizationId !==
      clientOrganizationId
  ) {
    throw new AuctionDraftError(
      "You cannot modify another organization’s auction.",
    );
  }

  const emdRequired = input.type === "FORWARD" && input.emdRequired;
  const gmbApprovalRequired = roleHasPermission(actor.role, "AUCTIONS:APPROVE") ? input.gmbApprovalRequired : undefined;

  return prisma.$transaction(async (tx) => {
    const update = await tx.auction.updateMany({
      where: {
        id: auctionId,
        status: "DRAFT",
        ...(input.updatedAt
          ? {
              updatedAt: input.updatedAt,
            }
          : {}),
      },

      data: {
        title: input.title,
        category: input.category,
        description: input.description,
        termsAndConditions:
          input.termsAndConditions,
        vendorRequirements:
          input.vendorRequirements,
        tenderNumber: input.tenderNumber,

        type: input.type,
        visibility: input.visibility,
        participationType:
          input.participationType,

        bidDirection:
          directionForType[input.type],

        clientOrganizationId,
        location: input.location,
        timezone: input.timezone,

        scheduledStartAt:
          input.scheduledStartAt,
        scheduledEndAt: input.endAt,

        currency: input.currency,

        bidStepAmount:
          input.bidStepAmount,
        minimumBidValue:
          input.minimumBidValue,
        maximumBidValue:
          input.maximumBidValue,

        autoExtensionEnabled:
          input.autoExtensionEnabled,
        extensionDurationMinutes:
          input.extensionDurationMinutes,

        emdRequired,
        emdAmount: emdRequired ? input.emdAmount : null,
        emdCurrency: emdRequired ? input.currency : null,
        securityDepositRequirement: emdRequired ? input.securityDepositRequirement ?? null : null,
        gmbApprovalRequired,
        vendorDocumentRequired: input.type === "FORWARD" ? input.vendorDocumentRequired : false,

        updatedById: actor.id,
      },
    });

    if (update.count !== 1) {
      throw new AuctionDraftError(
        "This draft was changed elsewhere. Refresh the page before saving your changes.",
      );
    }

    if (options.preserveItems) {
      await tx.auctionItem.updateMany({
        where: { auctionId, OR: [{ currency: null }, { currency: { not: input.currency } }] }, data: { currency: input.currency },
      });
    } else {
      await tx.auctionItem.deleteMany({ where: { auctionId } });

      await tx.auctionItem.createMany({
        data: input.items.map((item) => ({
          auctionId, ...draftLotData(item, input.currency),
        })),
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId: actor.id,
        action: "AUCTION_DRAFT_UPDATED",
        entityType: "AUCTION",
        entityId: auctionId,
        newValue: {
          auctionNumber:
            existing.auctionNumber,
          ...(gmbApprovalRequired !== undefined ? { gmbApprovalRequired } : {}),
          itemCount: options.preserveItems ? await tx.auctionItem.count({ where: { auctionId } }) : input.items.length,
        },
      },
    });

    return {
      id: auctionId,
      auctionNumber:
        existing.auctionNumber,
    };
  });
}

function draftLotData(item: DraftAuctionItemInput, currency: string) {
  return {
    lotNumber: item.lotNumber,
    name: item.name,
    description: item.description ?? null,
    quantity: item.quantity,
    unit: item.unit,
    startingPrice: item.startingPrice ?? null,
    currency,
    bidStepAmount: item.bidStepAmount ?? null,
    gstApplicable: item.gstApplicable ?? false,
    gstRate: item.gstApplicable ? item.gstRate ?? null : null,
  };
}

export async function changeDraftSubEvent(actor: AuthenticatedUser, auctionId: string, change: {
  updatedAt: string;
  lotId?: string;
  item?: Record<string, string>;
}) {
  if ((actor.role !== "ADMIN" && actor.role !== "SUPER_ADMIN") || actor.mustChangePassword || !roleHasPermission(actor.role, "AUCTIONS:UPDATE")) {
    throw new AuctionDraftError("Admin access is required to edit sub-events.");
  }
  return prisma.$transaction(async (tx) => {
    await lockAuction(tx, auctionId);
    const auction = await tx.auction.findUnique({
      where: { id: auctionId }, select: { status: true, type: true, currency: true, bidStepAmount: true, updatedAt: true },
    });
    if (auction?.status !== "DRAFT") throw new AuctionDraftError("Sub-events can only be changed in a draft event.");
    if (auction.updatedAt.toISOString() !== change.updatedAt) throw new AuctionDraftError("This event was changed elsewhere. Refresh before saving.");
    const existing = change.lotId ? await tx.auctionItem.findFirst({
      where: { id: change.lotId, auctionId },
      select: { id: true, lotNumber: true, _count: { select: { documents: true, media: true, bids: true, results: true, proxyBidLimits: true, bidPermissions: true } } },
    }) : null;
    if (change.lotId && !existing) throw new AuctionDraftError("This sub-event does not belong to the event.");

    let action: string;
    let lotNumber: string;
    if (change.item) {
      const gstApplicable = change.item.gstApplicable === "on";
      const result = validateDraftLots(JSON.stringify([{
        ...change.item, gstApplicable, gstRate: gstApplicable ? change.item.gstRate : "",
        bidStepAmount: auction.type === "RANK" ? "" : change.item.bidStepAmount,
      }]), auction.type, auction.bidStepAmount?.toNumber());
      if (!result.success) throw new AuctionDraftError(Object.values(result.errors).join(" "));
      const item = result.data[0];
      const duplicate = await tx.auctionItem.findFirst({ where: { auctionId, lotNumber: item.lotNumber, id: { not: existing?.id } }, select: { id: true } });
      if (duplicate) throw new AuctionDraftError("This lot number is already in use in the event.");
      const data = draftLotData({
        ...item, bidStepAmount: auction.type !== "RANK" && change.item.bidStepAmount?.trim() ? item.bidStepAmount : undefined,
      }, auction.currency);
      if (existing) await tx.auctionItem.update({ where: { id: existing.id }, data });
      else await tx.auctionItem.create({ data: { auctionId, ...data } });
      lotNumber = item.lotNumber;
      action = existing ? "SUB_EVENT_UPDATED" : "SUB_EVENT_ADDED";
    } else {
      if (!existing) throw new AuctionDraftError("Select a sub-event to remove.");
      if (Object.values(existing._count).some(Boolean)) throw new AuctionDraftError("This lot has linked files or bidding records. Review those records before removing it.");
      await tx.auctionItem.delete({ where: { id: existing.id } });
      lotNumber = existing.lotNumber;
      action = "SUB_EVENT_REMOVED";
    }

    await tx.auction.update({ where: { id: auctionId }, data: { updatedById: actor.id } });
    await tx.auditLog.create({ data: { actorUserId: actor.id, action, entityType: "AUCTION", entityId: auctionId, newValue: { lotNumber } } });
  });
}

export async function importDraftSubEvents(actor: AuthenticatedUser, auctionId: string, updatedAt: string, rows: readonly Record<string, unknown>[]) {
  if ((actor.role !== "ADMIN" && actor.role !== "SUPER_ADMIN") || actor.mustChangePassword || !roleHasPermission(actor.role, "AUCTIONS:UPDATE")) {
    throw new AuctionDraftError("Admin access is required to import sub-events.");
  }
  if (!rows.length || rows.length > 1000) throw new AuctionDraftError("Import between 1 and 1,000 sub-events.");
  return prisma.$transaction(async (tx) => {
    await lockAuction(tx, auctionId);
    const event = await tx.auction.findUnique({ where: { id: auctionId }, select: { status: true, updatedAt: true, type: true, currency: true, bidStepAmount: true } });
    if (event?.status !== "DRAFT") throw new AuctionDraftError("CSV import is only available for draft events.");
    if (event.updatedAt.toISOString() !== updatedAt) throw new AuctionDraftError("This event changed. Refresh the event before importing.");
    const validated = validateDraftLots(JSON.stringify(rows), event.type, event.bidStepAmount?.toNumber());
    if (!validated.success) {
      const messages = Object.entries(validated.errors).slice(0, 8).map(([field, message]) => {
        const row = /^item-(\d+)/.exec(field);
        return row ? `CSV row ${Number(row[1]) + 2}: ${message}` : message;
      });
      throw new AuctionDraftError(messages.join(" "));
    }
    const existing = await tx.auctionItem.findFirst({
      where: { auctionId, lotNumber: { in: validated.data.map(({ lotNumber }) => lotNumber) } }, select: { lotNumber: true },
    });
    if (existing) throw new AuctionDraftError(`Lot ${existing.lotNumber} already exists. Use unique numbers for new lots.`);
    const { count } = await tx.auctionItem.createMany({ data: validated.data.map((item, index) => ({
      auctionId, ...draftLotData({ ...item, bidStepAmount: event.type !== "RANK" && rows[index].bidStepAmount ? item.bidStepAmount : undefined }, event.currency),
    })) });
    await tx.auction.update({ where: { id: auctionId }, data: { updatedById: actor.id } });
    await tx.auditLog.create({ data: { actorUserId: actor.id, action: "SUB_EVENTS_IMPORTED", entityType: "AUCTION", entityId: auctionId, newValue: { count } } });
    return count;
  });
}
