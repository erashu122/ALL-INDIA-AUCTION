"use client";

import { useActionState, useState } from "react";

import { updateBidPermissionsAction, type BidPermissionActionState } from "@/app/admin/auctions/[auctionId]/bid-permissions/actions";
import { Alert, Button, Card, Input, Textarea } from "@/components/ui";
import type { EventBidPermissions } from "@/services/event-bid-permissions";

type ListChoice = { id: string; title: string; subtitle?: string; searchText: string; status?: string };

function SelectionList({ title, items, selected, onSelect, placeholder, disabled = false }: {
  title: string;
  items: ListChoice[];
  selected: Set<string>;
  onSelect: (ids: Set<string>) => void;
  placeholder: string;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const search = query.trim().toLocaleLowerCase();
  const matches = items.filter((item) => item.searchText.toLocaleLowerCase().includes(search));
  const allSelected = matches.length > 0 && matches.every(({ id }) => selected.has(id));

  function toggle(ids: string[], add: boolean) {
    const updated = new Set(selected);
    for (const id of ids) {
      if (add) updated.add(id);
      else updated.delete(id);
    }
    onSelect(updated);
  }

  return (
    <Card className="min-w-0 space-y-3 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        <p className="text-sm text-[var(--color-text-muted)]" aria-live="polite">{selected.size} selected · {matches.length} shown</p>
      </div>
      <Input type="search" value={query} aria-label={placeholder} placeholder={placeholder} onChange={(event) => setQuery(event.target.value)} />
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] pb-2 text-sm">
        <label className="flex cursor-pointer items-center gap-2 font-medium">
          <input type="checkbox" checked={allSelected} disabled={disabled || !matches.length} onChange={(event) => toggle(matches.map(({ id }) => id), event.target.checked)} />
          Select all shown
        </label>
        {selected.size > 0 && <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => onSelect(new Set())}>Clear selection</Button>}
      </div>
      <ul className="h-72 overflow-auto overscroll-contain divide-y divide-[var(--color-border)] pr-1">
        {matches.map((item) => (
          <li key={item.id}>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-3 hover:bg-[var(--color-surface-muted)]">
              <input className="mt-1" type="checkbox" checked={selected.has(item.id)} disabled={disabled} onChange={(event) => toggle([item.id], event.target.checked)} />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-medium">{item.title}</span>
                {item.subtitle && <span className="block break-words text-xs text-[var(--color-text-muted)]">{item.subtitle}</span>}
              </span>
              {item.status && <span className="max-w-32 text-right text-xs text-[var(--color-text-muted)]">{item.status}</span>}
            </label>
          </li>
        ))}
        {matches.length === 0 && <li className="p-3 text-sm text-[var(--color-text-muted)]">No matches.</li>}
      </ul>
    </Card>
  );
}

export function EventBidPermissionForm({ auctionId, editable, emdRequired, vendors, lots }: {
  auctionId: string;
  editable: boolean;
  emdRequired: boolean;
  vendors: EventBidPermissions["vendors"];
  lots: EventBidPermissions["lots"];
}) {
  const [vendorIds, setVendorIds] = useState<Set<string>>(new Set());
  const [lotIds, setLotIds] = useState<Set<string>>(new Set());
  const [scope, setScope] = useState<"event" | "lots">("event");
  const [operation, setOperation] = useState<"grant" | "revoke">("grant");
  const [withdrawBids, setWithdrawBids] = useState(false);
  const [result, submit, pending] = useActionState(updateBidPermissionsAction.bind(null, auctionId), {} as BidPermissionActionState);
  const selectedVendors = vendors.filter((vendor) => vendorIds.has(vendor.id));
  const viewedVendor = selectedVendors.length === 1 ? selectedVendors[0] : undefined;
  const overrides = new Map(viewedVendor?.overrides.map((entry) => [entry.auctionItemId, entry.allowed]));
  const selectedLots = lots.filter((lot) => lotIds.has(lot.id));
  const canSubmit = editable && selectedVendors.length > 0 && (scope === "event" || selectedLots.length > 0)
    && (operation !== "grant" || selectedVendors.every((vendor) => vendor.isActive));

  return (
    <form action={submit} className="space-y-4" onSubmit={(event) => {
      if (operation === "revoke" && !window.confirm(withdrawBids
        ? "Withdraw access and existing bids for the selected parties and lots?"
        : "Withdraw bidding access for the selected parties and lots?")) event.preventDefault();
    }}>
      <div className="grid gap-4 lg:grid-cols-2">
        <SelectionList title="Parties" placeholder="Search party name, email or registration number" selected={vendorIds} onSelect={setVendorIds} disabled={pending}
          items={vendors.map((vendor) => ({
            id: vendor.id, title: vendor.displayName || vendor.legalName,
            subtitle: [vendor.email, vendor.registrationReference, !vendor.isActive && "Inactive vendor"].filter(Boolean).join(" · "),
            searchText: [vendor.legalName, vendor.displayName, vendor.email, vendor.registrationReference].filter(Boolean).join(" "),
            status: vendor.allowedLotCount ? `${vendor.allowedLotCount}/${lots.length} lots${emdRequired ? ` · EMD ${vendor.emdStatus.toLowerCase()}` : ""}`
              : vendor.status === "WITHDRAWN" ? "Withdrawn" : "No lot access",
          }))} />
        <SelectionList title="Lots" placeholder="Search lot number or item name" selected={lotIds} disabled={pending}
          onSelect={(ids) => { setLotIds(ids); if (ids.size) setScope("lots"); }}
          items={lots.map((lot) => ({
            id: lot.id, title: `${lot.lotNumber} · ${lot.name}`, searchText: `${lot.lotNumber} ${lot.name}`,
            status: viewedVendor ? viewedVendor.status === "APPROVED" && (overrides.get(lot.id) ?? viewedVendor.allLotsAllowed)
              ? "Granted" : "No access" : undefined,
          }))} />
      </div>
      {editable && (
        <Card className="space-y-4 p-4 sm:p-5">
          {selectedVendors.map(({ id }) => <input key={id} name="vendorId" type="hidden" value={id} />)}
          {scope === "lots" && selectedLots.map(({ id }) => <input key={id} name="lotId" type="hidden" value={id} />)}
          <div className="flex flex-wrap gap-x-8 gap-y-4">
            <fieldset disabled={pending} className="space-y-2">
              <legend className="text-sm font-semibold">Apply to</legend>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2"><input type="radio" name="scope" value="event" checked={scope === "event"} onChange={() => setScope("event")} /> Entire event</label>
                <label className="flex items-center gap-2"><input type="radio" name="scope" value="lots" checked={scope === "lots"} onChange={() => setScope("lots")} /> Selected lots</label>
              </div>
            </fieldset>
            <fieldset disabled={pending} className="space-y-2">
              <legend className="text-sm font-semibold">Permission</legend>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2"><input type="radio" name="operation" value="grant" checked={operation === "grant"} onChange={() => setOperation("grant")} /> Grant access</label>
                <label className="flex items-center gap-2"><input type="radio" name="operation" value="revoke" checked={operation === "revoke"} onChange={() => setOperation("revoke")} /> Withdraw access</label>
              </div>
            </fieldset>
          </div>
          {operation === "revoke" && <label className="flex items-center gap-2 text-sm">
            <input name="withdrawBids" type="checkbox" value="yes" checked={withdrawBids} onChange={(event) => setWithdrawBids(event.target.checked)} /> Withdraw existing bids as well
          </label>}
          <label className="block text-sm font-medium">
            {operation === "revoke" ? "Reason for withdrawal" : "Reason (optional)"}
            <Textarea className="mt-1" name="reason" required={operation === "revoke"} rows={2} maxLength={500} />
          </label>
          {emdRequired && <p className="text-sm text-[var(--color-text-muted)]">Parties can bid after their EMD is verified.</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant={operation === "revoke" ? "danger" : "primary"} disabled={pending || !canSubmit}>{pending ? "Saving…" : operation === "revoke" ? "Withdraw bid access" : "Grant bid access"}</Button>
            <p className="text-sm text-[var(--color-text-muted)]">{selectedVendors.length} {selectedVendors.length === 1 ? "party" : "parties"} · {scope === "event" ? "Entire event" : `${selectedLots.length} selected lots`}</p>
          </div>
          {result.error && <Alert variant="danger">{result.error}</Alert>}
          {result.success && <Alert variant="success">{result.success}</Alert>}
        </Card>
      )}
    </form>
  );
}
