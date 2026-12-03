"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";

import {
  createDraftAction,
  createEventAction,
  updateDraftAction,
  updateEventAction,
  type DraftActionState,
} from "@/app/auctions/actions";

import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  Select,
  Textarea,
} from "@/components/ui";
import { DEFAULT_AUCTION_TIME_ZONE } from "@/lib/auction-schedule";

const initialState: DraftActionState = {};

export type ClientOrganizationOption = {
  id: string;
  name: string;
};

type AuctionType = "FORWARD" | "REVERSE" | "RANK";

type LotFormValue = {
  id?: string;
  lotNumber: string;
  name: string;
  quantity: string;
  unit: string;
  startingPrice?: string | null;
  description?: string | null;

  bidStepAmount?: string | null;

  gstApplicable: boolean;
  gstRate?: string | null;
};

export type DraftFormData = {
  auctionNumber: string;
  autoExtensionEnabled: boolean;
  category: string | null;

  bidStepAmount?: string | null;

  clientOrganizationId: string;
  clientOrganizationName?: string;

  currency: "INR" | "USD" | "EUR" | "GBP";

  description?: string | null;

  emdAmount?: string | null;
  emdRequired: boolean;
  gmbApprovalRequired: boolean;

  extensionDurationMinutes?: number | null;

  id: string;

  items: readonly LotFormValue[];

  location?: string | null;

  maximumBidValue?: string | null;
  minimumBidValue?: string | null;

  participationType: "OPEN" | "RESTRICTED";

  scheduledEndAt: string;
  scheduledStartAt: string;

  securityDepositRequirement?: string | null;

  status: string;

  tenderNumber?: string | null;

  timezone: string;

  title: string;

  type: AuctionType;

  updatedAt: string;

  visibility: "PUBLIC" | "PRIVATE";
};

type DraftAuctionFormProps = {
  clientOrganizations?: readonly ClientOrganizationOption[];
  initial?: DraftFormData;
  portal?: "admin" | "client";
};

export function DraftAuctionForm({
  clientOrganizations,
  initial,
  portal = "client",
}: DraftAuctionFormProps) {
  const eventOnly = portal === "admin";
  const [emdRequired, setEmdRequired] = useState(initial?.emdRequired ?? true);
  const [clientChoice, setClientChoice] = useState(initial?.clientOrganizationId ?? (eventOnly && !clientOrganizations?.length ? "new-client" : ""));
  const [scheduledStartAt, setScheduledStartAt] = useState(initial?.scheduledStartAt ?? "");
  const [scheduledEndAt, setScheduledEndAt] = useState(initial?.scheduledEndAt ?? "");
  const [timezone, setTimezone] = useState(initial?.timezone || DEFAULT_AUCTION_TIME_ZONE);
  const [auctionType, setAuctionType] =
    useState<AuctionType>(
      initial?.type ?? "FORWARD",
    );

  const [lots, setLots] = useState<LotFormValue[]>(
    () =>
      initial?.items.map((item) => ({
        ...item,
        gstApplicable:
          item.gstApplicable ?? false,
      })) ?? [newLot("1")],
  );

  const updateAction = useMemo(
    () =>
      initial
        ? (eventOnly ? updateEventAction : updateDraftAction).bind(
            null,
            initial.id,
          )
        : undefined,
    [initial, eventOnly],
  );

  const [state, action, pending] =
    useActionState(
      updateAction ?? (eventOnly ? createEventAction : createDraftAction),
      initialState,
    );

  const fieldError = (name: string) =>
    state.errors?.[name];

  const isEditing = Boolean(initial);

  const destination = initial
    ? `/${portal}/auctions/${initial.id}`
    : `/${portal}/auctions`;

  const isForward =
    auctionType === "FORWARD";

  const isReverse =
    auctionType === "REVERSE";

  const isRank =
    auctionType === "RANK";

  function changeLot(
    index: number,
    field: keyof LotFormValue,
    value: string,
  ) {
    setLots((current) =>
      current.map((lot, lotIndex) =>
        lotIndex === index
          ? {
              ...lot,
              [field]: value,
            }
          : lot,
      ),
    );
  }

  function toggleGst(index: number) {
    setLots((current) =>
      current.map((lot, lotIndex) =>
        lotIndex === index
          ? {
              ...lot,
              gstApplicable:
                !lot.gstApplicable,
              gstRate:
                !lot.gstApplicable
                  ? lot.gstRate ?? "18"
                  : "",
            }
          : lot,
      ),
    );
  }

  function addLot() {
    setLots((current) => [
      ...current,
      newLot(
        String(current.length + 1),
      ),
    ]);
  }

  function removeLot(index: number) {
    setLots((current) =>
      current.length > 1
        ? current.filter(
            (_, lotIndex) =>
              lotIndex !== index,
          )
        : current,
    );
  }

  const payloadLots = lots.map((lot) => ({
    ...lot,

    /*
     * Rank auctions do not use a bid step.
     */
    bidStepAmount: isRank
      ? ""
      : lot.bidStepAmount ?? "",

    gstApplicable:
      Boolean(lot.gstApplicable),

    gstRate:
      lot.gstApplicable
        ? lot.gstRate ?? ""
        : "",
  }));

  return (
    <form
      action={action}
      className="mx-auto max-w-5xl space-y-6"
    >
      {state.error ? (
        <Alert variant="danger">
          {state.error}
        </Alert>
      ) : null}

      {!eventOnly && <input
        name="itemsPayload"
        type="hidden"
        value={JSON.stringify(payloadLots)}
      />}

      <input
        name="type"
        type="hidden"
        value={auctionType}
      />

      {initial ? (
        <input
          name="updatedAt"
          type="hidden"
          value={initial.updatedAt}
        />
      ) : null}

      {!eventOnly && (auctionType !== "RANK" ? (
        <input
          name="bidStepAmount"
          type="hidden"
          value={
            lots[0]?.bidStepAmount ?? ""
          }
        />
      ) : (
        <input
          name="bidStepAmount"
          type="hidden"
          value=""
        />
      ))}

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-[var(--color-text-muted)]">
              {isEditing
                ? "Auction draft editor"
                : eventOnly ? "Event details" : "Create Auction"}
            </p>

            <h1 className="mt-1 text-2xl font-semibold">
              {initial?.title ??
                (eventOnly ? "Add event" : "Create New Auction")}
            </h1>

            <p className="mt-2 text-sm text-[var(--color-text-muted)]">
              Select the auction type first.
              The form will show only the
              settings relevant to that auction.
            </p>
          </div>

          {initial ? (
            <div className="text-right">
              <p className="text-sm font-medium">
                {initial.auctionNumber}
              </p>

              <Badge variant="warning">
                {initial.status}
              </Badge>
            </div>
          ) : null}
        </div>
      </Card>

      {/* AUCTION TYPE */}

      <Card>
        <SectionTitle
          title="1. Select Auction Type"
          description="Choose how vendors will compete."
        />

        <div className="grid gap-3 md:grid-cols-3">
          <AuctionTypeCard
            selected={isForward}
            title="Forward Auction"
            description="Price moves upward. Highest valid bid wins."
            onClick={() =>
              setAuctionType("FORWARD")
            }
          />

          <AuctionTypeCard
            selected={isReverse}
            title="Reverse Auction"
            description="Price moves downward. Lowest valid bid wins."
            onClick={() =>
              setAuctionType("REVERSE")
            }
          />

          <AuctionTypeCard
            selected={isRank}
            title="Rank Auction"
            description="Vendors compete based on their ranking."
            onClick={() =>
              setAuctionType("RANK")
            }
          />
        </div>
      </Card>

      {/* BASIC INFORMATION */}

      <Card className="grid gap-4 md:grid-cols-2">
        <SectionTitle
          title="2. Basic Information"
          description="Enter the main auction and client details."
        />

        {clientOrganizations ? (
          <Field
            error={fieldError(
              "clientOrganizationId",
            )}
            label="Client organization"
          >
            <Select
              value={clientChoice}
              onChange={(event) => setClientChoice(event.target.value)}
              name="clientOrganizationId"
              required
            >
              <option value="">
                Select client organization
              </option>
              {eventOnly && !isEditing && <option value="new-client">Add a new client organization</option>}

              {clientOrganizations.map(
                (organization) => (
                  <option
                    key={organization.id}
                    value={organization.id}
                  >
                    {organization.name}
                  </option>
                ),
              )}
            </Select>
          </Field>
        ) : null}

        {eventOnly && !isEditing && clientChoice === "new-client" && <Field label="New client organization name">
          <Input name="newClientOrganizationName" maxLength={150} required />
        </Field>}

        {initial && !clientOrganizations ? (
          <ReadOnlyField
            label="Client organization"
            value={
              initial.clientOrganizationName ??
              "Assigned client organization"
            }
          />
        ) : null}

        <Field
          className={
            clientOrganizations || initial
              ? ""
              : "md:col-span-2"
          }
          error={fieldError("title")}
          label="Auction title"
        >
          <Input
            defaultValue={initial?.title}
            name="title"
            placeholder="e.g. Sale of Scrap Material"
            required
          />
        </Field>

        <Field
          error={fieldError("category")}
          label="Auction category"
        >
          <Input
            name="category"
            placeholder="e.g. Scrap, Metal, Transport"
            defaultValue={initial?.category ?? ""}
            required
          />
        </Field>

        <Field label="Tender reference">
          <Input
            defaultValue={
              initial?.tenderNumber ?? ""
            }
            name="tenderNumber"
            placeholder="Optional"
          />
        </Field>

        <Field label="Location">
          <Input
            defaultValue={
              initial?.location ?? ""
            }
            name="location"
            placeholder="Auction location"
          />
        </Field>

        <Field
          className="md:col-span-2"
          label="Description"
        >
          <Textarea
            defaultValue={
              initial?.description ?? ""
            }
            name="description"
            placeholder="Describe the material, service or requirement."
            rows={3}
          />
        </Field>
      </Card>

      {/* CURRENCY + COMMON PRICING */}

      <Card className="grid gap-4 md:grid-cols-2">
        <SectionTitle
          title="3. Auction Settings"
          description="Currency and participation settings."
        />

        <Field
          error={fieldError("currency")}
          label="Currency"
        >
          <Select
            defaultValue={
              initial?.currency ?? "INR"
            }
            name="currency"
          >
            <option value="INR">
              INR - Indian Rupee
            </option>

            <option value="USD">
              USD - US Dollar
            </option>

            <option value="EUR">
              EUR - Euro
            </option>

            <option value="GBP">
              GBP - British Pound
            </option>
          </Select>
        </Field>

        <Field label="Visibility">
          <Select
            defaultValue={
              initial?.visibility ?? "PRIVATE"
            }
            name="visibility"
          >
            <option value="PRIVATE">
              Private
            </option>

            <option value="PUBLIC">
              Public
            </option>
          </Select>
        </Field>

        <Field label="Participation">
          <Select
            defaultValue={
              initial?.participationType ??
              "RESTRICTED"
            }
            name="participationType"
          >
            <option value="RESTRICTED">
              Restricted
            </option>

            <option value="OPEN">
              Open
            </option>
          </Select>
        </Field>
      </Card>

      {/* LOTS */}

      {!eventOnly && <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">
              4. Item / Lot Details
            </h2>

            <p className="mt-1 text-sm text-[var(--color-text-muted)]">
              Each lot can have its own price,
              bid step and GST settings.
            </p>
          </div>

          <Button
            onClick={addLot}
            type="button"
            variant="outline"
          >
            + Add Item
          </Button>
        </div>

        {fieldError("items") ? (
          <Alert variant="danger">
            {fieldError("items")}
          </Alert>
        ) : null}

        <div className="space-y-4">
          {lots.map((lot, index) => (
            <Card
              className="bg-[var(--color-surface-muted)] p-4 shadow-none"
              key={
                lot.id ??
                `${lot.lotNumber}-${index}`
              }
            >
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold">
                    Item {index + 1}
                  </h3>

                  <p className="text-xs text-[var(--color-text-muted)]">
                    Lot {lot.lotNumber || index + 1}
                  </p>
                </div>

                <Button
                  disabled={lots.length === 1}
                  onClick={() =>
                    removeLot(index)
                  }
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  Remove
                </Button>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <Field
                  error={fieldError(
                    `item-${index}`,
                  )}
                  label="Lot number"
                >
                  <Input
                    onChange={(event) =>
                      changeLot(
                        index,
                        "lotNumber",
                        event.target.value,
                      )
                    }
                    value={lot.lotNumber}
                  />
                </Field>

                <Field
                  error={fieldError(
                    `item-${index}`,
                  )}
                  label="Item / Material name"
                >
                  <Input
                    onChange={(event) =>
                      changeLot(
                        index,
                        "name",
                        event.target.value,
                      )
                    }
                    placeholder="e.g. Steel Scrap"
                    value={lot.name}
                  />
                </Field>

                <Field
                  error={fieldError(
                    `item-${index}`,
                  )}
                  label="Quantity"
                >
                  <Input
                    inputMode="decimal"
                    onChange={(event) =>
                      changeLot(
                        index,
                        "quantity",
                        event.target.value,
                      )
                    }
                    placeholder="100"
                    value={lot.quantity}
                  />
                </Field>

                <Field
                  error={fieldError(
                    `item-${index}`,
                  )}
                  label="Unit"
                >
                  <Input
                    onChange={(event) =>
                      changeLot(
                        index,
                        "unit",
                        event.target.value,
                      )
                    }
                    placeholder="MT / KG / Nos"
                    value={lot.unit}
                  />
                </Field>

                <Field label="Starting price">
                  <Input
                    inputMode="decimal"
                    onChange={(event) =>
                      changeLot(
                        index,
                        "startingPrice",
                        event.target.value,
                      )
                    }
                    placeholder="Starting price"
                    value={
                      lot.startingPrice ?? ""
                    }
                  />
                </Field>

                {!isRank ? (
                  <Field
                    label={
                      isForward
                        ? "Bid Increment"
                        : "Bid Decrement"
                    }
                  >
                    <Input
                      inputMode="decimal"
                      onChange={(event) =>
                        changeLot(
                          index,
                          "bidStepAmount",
                          event.target.value,
                        )
                      }
                      placeholder={
                        isForward
                          ? "Amount added to each bid"
                          : "Amount reduced from each bid"
                      }
                      value={
                        lot.bidStepAmount ?? ""
                      }
                    />

                    <span className="mt-1 block text-xs text-[var(--color-text-muted)]">
                      Maximum single bid movement:
                      5 × this amount.
                    </span>
                  </Field>
                ) : null}

                {/* GST */}

                <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white p-3">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input
                      checked={
                        lot.gstApplicable
                      }
                      onChange={() =>
                        toggleGst(index)
                      }
                      type="checkbox"
                    />

                    GST Applicable
                  </label>

                  {lot.gstApplicable ? (
                    <div className="mt-3">
                      <label className="mb-2 block text-sm font-medium">
                        GST Rate
                      </label>

                      <Select
                        onChange={(event) =>
                          changeLot(
                            index,
                            "gstRate",
                            event.target.value,
                          )
                        }
                        value={
                          lot.gstRate ?? "18"
                        }
                      >
                        <option value="">
                          Select GST rate
                        </option>

                        <option value="5">
                          5%
                        </option>

                        <option value="12">
                          12%
                        </option>

                        <option value="18">
                          18%
                        </option>

                        <option value="28">
                          28%
                        </option>
                      </Select>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-[var(--color-text-muted)]">
                      No GST will be applied to
                      this lot.
                    </p>
                  )}
                </div>

                <Field
                  className="md:col-span-2"
                  label="Item description"
                >
                  <Textarea
                    onChange={(event) =>
                      changeLot(
                        index,
                        "description",
                        event.target.value,
                      )
                    }
                    placeholder="Optional item specifications and details"
                    rows={2}
                    value={
                      lot.description ?? ""
                    }
                  />
                </Field>
              </div>
            </Card>
          ))}
        </div>
      </Card>}

      {/* PRICING */}

      <Card className="grid gap-4 md:grid-cols-2">
        <SectionTitle
          title={
            isForward
              ? `${eventOnly ? "4" : "5"}. Forward Auction Pricing`
              : isReverse
                ? `${eventOnly ? "4" : "5"}. Reverse Auction Pricing`
                : `${eventOnly ? "4" : "5"}. Rank Auction Settings`
          }
          description={
            isForward
              ? "Vendors compete by increasing the price."
              : isReverse
                ? "Vendors compete by reducing the price."
                : "Vendors are ranked according to the bidding result."
          }
        />
        {eventOnly && !isRank && <Field error={fieldError("bidStepAmount")} label={isForward ? "Default bid increment" : "Default bid decrement"}>
          <Input name="bidStepAmount" required type="number" min="0.01" step="0.01" defaultValue={initial?.bidStepAmount ?? ""} />
        </Field>}

        {isForward ? (
          <>
            <Field label="Minimum bid value">
              <Input
                defaultValue={
                  initial?.minimumBidValue ??
                  ""
                }
                inputMode="decimal"
                name="minimumBidValue"
                placeholder="Optional"
              />
            </Field>

            <Field
              error={fieldError(
                "maximumBidValue",
              )}
              label="Maximum bid value"
            >
              <Input
                defaultValue={
                  initial?.maximumBidValue ??
                  ""
                }
                inputMode="decimal"
                name="maximumBidValue"
                placeholder="Optional"
              />
            </Field>
          </>
        ) : null}

        {isReverse ? (
          <Field
            error={fieldError(
              "maximumBidValue",
            )}
            label="Maximum bid value"
          >
            <Input
              defaultValue={
                initial?.maximumBidValue ?? ""
              }
              inputMode="decimal"
              name="maximumBidValue"
              placeholder="Optional"
            />
          </Field>
        ) : null}

        {isRank ? (
          <Field
            className="md:col-span-2"
            label="Ranking information"
          >
            <Textarea
              defaultValue=""
              name="securityDepositRequirement"
              placeholder="Enter ranking / bid rules if required."
              rows={3}
            />
          </Field>
        ) : null}
      </Card>

      {/* SCHEDULE */}

      <Card className="grid gap-4 md:grid-cols-2">
        <SectionTitle
          title="6. Auction Schedule"
          description="Enter the start and end times in the auction time zone."
        />

        <Field
          error={fieldError(
            "scheduledStartAt",
          )}
          label="Auction start"
        >
          <Input
            name="scheduledStartAt"
            onChange={(event) => setScheduledStartAt(event.target.value)}
            required
            step="any"
            type="datetime-local"
            value={scheduledStartAt}
          />
        </Field>

        <Field
          error={fieldError("endAt")}
          label="Auction end"
        >
          <Input
            name="endAt"
            onChange={(event) => setScheduledEndAt(event.target.value)}
            required
            step="any"
            type="datetime-local"
            value={scheduledEndAt}
          />
        </Field>

        <Field
          error={fieldError("timezone")}
          label="Time zone"
        >
          <Input
            name="timezone"
            onChange={(event) => setTimezone(event.target.value)}
            placeholder={DEFAULT_AUCTION_TIME_ZONE}
            required
            value={timezone}
          />
        </Field>

        <Field
          error={fieldError(
            "extensionDurationMinutes",
          )}
          label="Auto-extension duration"
        >
          <Input
            defaultValue={
              initial?.extensionDurationMinutes ??
              ""
            }
            inputMode="numeric"
            name="extensionDurationMinutes"
            placeholder="e.g. 5"
          />
        </Field>

        <label className="flex items-center gap-2 self-end text-sm">
          <input
            defaultChecked={
              initial?.autoExtensionEnabled ??
              false
            }
            name="autoExtensionEnabled"
            type="checkbox"
          />

          Enable auto-extension
        </label>
      </Card>

      {eventOnly && (
        <Card className="space-y-3">
          <SectionTitle title="GMB approval" description="Choose the review policy for this event." />
          <Field label="Review policy">
            <Select name="gmbApprovalRequired" defaultValue={initial?.gmbApprovalRequired === false ? "optional" : "required"}>
              <option value="required">Require GMB approval</option>
              <option value="optional">Proceed without GMB approval</option>
            </Select>
          </Field>
        </Card>
      )}

      {isForward ? (
        <Card className="grid gap-4 md:grid-cols-2">
          <SectionTitle
            title="7. EMD & Security"
            description="Vendors submit a document for approval. When EMD is enabled, their deposit also needs verification."
          />

          <label className="flex items-center gap-2 self-end text-sm font-medium">
            <input
              checked={emdRequired}
              onChange={(event) => setEmdRequired(event.target.checked)}
              name="emdRequired"
              type="checkbox"
            />

            Require EMD
          </label>

          <Field
            error={fieldError(
              "emdAmount",
            )}
            label={`EMD amount${emdRequired ? " (required)" : ""}`}
          >
            <Input
              defaultValue={
                initial?.emdAmount ?? ""
              }
              inputMode="decimal"
              required={emdRequired}
              name="emdAmount"
              placeholder="Enter EMD amount"
            />
          </Field>

          <Field
            className="md:col-span-2"
            label="EMD payment instructions"
          >
            <Textarea
              defaultValue={
                initial?.securityDepositRequirement ??
                ""
              }
              name="securityDepositRequirement"
              placeholder="Enter the approved payment method and beneficiary details for vendors."
              maxLength={2_000}
              rows={3}
            />
          </Field>
        </Card>
      ) : isReverse ? <Card><SectionTitle title="EMD" description="Reverse events are EMD-free." /></Card> : null}

      {/* SAVE */}

      <div className="flex flex-wrap justify-end gap-3">
        <Link
          className="inline-flex h-10 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white px-4 text-sm font-medium text-[var(--color-text)] hover:bg-[var(--color-surface-muted)]"
          href={destination}
        >
          Cancel
        </Link>

        <Button
          disabled={pending}
          size="lg"
          type="submit"
        >
          {pending
            ? "Saving draft..."
            : eventOnly && !isEditing ? "Save and add sub-events" : "Save Draft"}
        </Button>
      </div>
    </form>
  );
}

function newLot(
  lotNumber: string,
): LotFormValue {
  return {
    lotNumber,
    name: "",
    quantity: "",
    unit: "",
    startingPrice: "",
    description: "",
    bidStepAmount: "",
    gstApplicable: false,
    gstRate: "",
  };
}

function SectionTitle({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className="md:col-span-2">
      <h2 className="text-lg font-semibold">
        {title}
      </h2>

      {description ? (
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          {description}
        </p>
      ) : null}
    </div>
  );
}

function Field({
  children,
  className,
  error,
  label,
}: {
  children: React.ReactNode;
  className?: string;
  error?: string;
  label: string;
}) {
  return (
    <label className={className}>
      <span className="mb-2 block text-sm font-medium">
        {label}
      </span>

      {children}

      {error ? (
        <span className="mt-1 block text-xs text-[var(--color-danger)]">
          {error}
        </span>
      ) : null}
    </label>
  );
}

function ReadOnlyField({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div>
      <span className="mb-2 block text-sm font-medium">
        {label}
      </span>

      <p className="h-10 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] px-3 py-2 text-sm">
        {value}
      </p>
    </div>
  );
}

function AuctionTypeCard({
  selected,
  title,
  description,
  onClick,
}: {
  selected: boolean;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      className={`rounded-[var(--radius-md)] border p-4 text-left transition ${
        selected
          ? "border-[var(--color-primary)] bg-[var(--color-primary-soft)] ring-1 ring-[var(--color-primary)]"
          : "border-[var(--color-border)] bg-white hover:bg-[var(--color-surface-muted)]"
      }`}
      onClick={onClick}
      type="button"
    >
      <div className="flex items-start gap-3">
        <span
          className={`mt-1 h-4 w-4 rounded-full border ${
            selected
              ? "border-[var(--color-primary)] bg-[var(--color-primary)]"
              : "border-[var(--color-border)]"
          }`}
        />

        <div>
          <p className="font-semibold">
            {title}
          </p>

          <p className="mt-1 text-xs text-[var(--color-text-muted)]">
            {description}
          </p>
        </div>
      </div>
    </button>
  );
}
