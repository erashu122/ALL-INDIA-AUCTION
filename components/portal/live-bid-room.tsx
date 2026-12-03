"use client";

import Link from "next/link";
import { memo, useActionState, useCallback, useEffect, useRef, useState } from "react";

import { Alert, Badge, Button, EmptyState, Input, Select } from "@/components/ui";
import { formatAuctionTime } from "@/lib/auction-schedule";
import type { VendorBidRoom } from "@/services/live-auctions";
import styles from "./live-bid-room.module.css";

const lotsPerPage = 20;
const moneyGrouping = new Intl.NumberFormat("en-IN");
type Lot = VendorBidRoom["lots"][number];
type LotFilter = "all" | "open" | "leading" | "outbid" | "closed";

function countdown(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

function displayPrice(value: string | null) {
  if (value === null) return "—";
  const [integer, decimals = "00"] = value.split(".");
  return `${moneyGrouping.format(BigInt(integer))}.${decimals}`;
}

export function LiveBidRoom({ room: initialRoom }: { room: VendorBidRoom }) {
  const [room, setRoom] = useState(initialRoom);
  const [clock, setClock] = useState(initialRoom.serverTime);
  const [connection, setConnection] = useState<"connected" | "reconnecting" | "unavailable">("connected");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<LotFilter>("all");
  const [page, setPage] = useState(0);
  const clockBase = useRef({ time: initialRoom.serverTime, receivedAt: 0 });
  const refresh = useRef<(() => Promise<void>) | null>(null);
  const afterUpdate = useCallback(() => void refresh.current?.(), []);
  const start = Date.parse(room.startsAt);
  const end = Date.parse(room.endsAt);
  const upcoming = clock < start;
  const active = room.biddingOpen && clock >= start && clock < end && connection === "connected";
  const finished = ["CLOSED", "RESULT_DECLARED", "COMPLETED"].includes(room.status);
  const unavailable = connection === "unavailable";
  const reverse = room.type === "REVERSE";

  useEffect(() => {
    clockBase.current = { time: initialRoom.serverTime, receivedAt: performance.now() };
    const tick = window.setInterval(() => {
      const { time, receivedAt } = clockBase.current;
      setClock(time + performance.now() - receivedAt);
    }, 1000);
    return () => window.clearInterval(tick);
  }, [initialRoom.serverTime]);

  useEffect(() => {
    if (finished || unavailable) return;
    let version: string | null = null;
    let request: AbortController | undefined;
    let stopped = false;
    let failures = 0;
    let timer: number | undefined;

    async function refreshSnapshot() {
      if (document.visibilityState !== "visible" || request || stopped) return;
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(`/api/vendor/live/${initialRoom.id}/snapshot`, {
          cache: "no-store", headers: version ? { "If-None-Match": version } : undefined, signal: controller.signal,
        });
        if (stopped) return;
        if (response.status === 401 || response.status === 404) {
          setConnection("unavailable");
          return;
        }
        if (!response.ok && response.status !== 304) throw new Error("Snapshot unavailable");

        const serverTime = Number(response.headers.get("X-Auction-Time"));
        if (serverTime > 0) clockBase.current = { time: serverTime, receivedAt: performance.now() };
        if (response.status !== 304) {
          const snapshot: Omit<VendorBidRoom, "serverTime"> = await response.json();
          if (stopped) return;
          version = response.headers.get("ETag");
          setRoom({ ...snapshot, serverTime });
        }
        failures = 0;
        setConnection("connected");
      } catch {
        if (!stopped) {
          failures = Math.min(failures + 1, 3);
          setConnection("reconnecting");
        }
      } finally {
        window.clearTimeout(timeout);
        request = undefined;
      }
    }

    refresh.current = refreshSnapshot;
    function queueRefresh() {
      window.clearTimeout(timer);
      // Stagger polling across rooms, and reduce retry traffic while a connection is unavailable.
      if (stopped || document.visibilityState !== "visible") return;
      timer = window.setTimeout(async () => {
        await refreshSnapshot();
        queueRefresh();
      }, 2500 * 2 ** failures + Math.random() * 500);
    }
    function onVisibilityChange() {
      window.clearTimeout(timer);
      if (document.visibilityState === "visible") {
        void refreshSnapshot();
        queueRefresh();
      }
    }
    queueRefresh();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      stopped = true;
      request?.abort();
      refresh.current = null;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [finished, initialRoom.id, unavailable]);

  if (unavailable) {
    return <Alert variant="warning">This bid room is unavailable. <Link className="underline" href="/vendor/live">Return to live auctions</Link>.</Alert>;
  }

  const closed = finished || clock >= end;
  const lotIsClosed = (lot: Lot) => closed || clock >= Date.parse(lot.endsAt);
  const openCount = upcoming || closed ? 0 : room.lots.filter((lot) => !lotIsClosed(lot)).length;
  const leadingCount = room.lots.filter((lot) => lot.leading).length;
  const search = query.trim().toLowerCase();
  const matchingLots = room.lots.filter((lot) => {
    if (!`${lot.lotNumber} ${lot.name}`.toLowerCase().includes(search)) return false;
    if (filter === "open") return !upcoming && !lotIsClosed(lot);
    if (filter === "leading") return lot.leading;
    if (filter === "outbid") return lot.myRank !== null && !lot.leading;
    if (filter === "closed") return lotIsClosed(lot);
    return true;
  });
  const pageCount = Math.max(1, Math.ceil(matchingLots.length / lotsPerPage));
  const currentPage = Math.min(page, pageCount - 1);
  const firstLot = currentPage * lotsPerPage;
  const shown = matchingLots.slice(firstLot, firstLot + lotsPerPage);

  return (
    <section className="mx-auto min-w-0 max-w-[100rem] space-y-5">
      <nav className="flex flex-wrap items-center justify-between gap-3 text-sm font-medium text-[var(--color-brand-text)]" aria-label="Auction navigation">
        <Link href="/vendor/live" className="hover:underline">← Live auctions</Link>
        <Link href="/vendor/bids" className="hover:underline">My bids and receipts</Link>
      </nav>

      <header className={styles.header}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium tracking-wide">
            <span>{room.auctionNumber}</span>
            <span className="text-emerald-200">· {reverse ? "Reverse auction" : "Forward auction"}</span>
          </div>
          <h1 className="mt-2 break-words text-2xl font-semibold tracking-tight sm:text-[2rem]">{room.title}</h1>
          <p className="mt-2 text-sm text-emerald-50/85">{reverse ? "Lower bids lead" : "Higher bids lead"} · {room.currency}</p>
          <div className="mt-5 flex flex-wrap gap-x-6 gap-y-1 text-xs text-emerald-50/85">
            <span>Start {formatAuctionTime(new Date(start), room.timezone)}</span>
            <span>Final close {formatAuctionTime(new Date(end), room.timezone)}</span>
          </div>
        </div>
        <div className={styles.eventClock}>
          <span className="text-xs font-medium text-emerald-50/85">{closed ? "Bidding closed" : upcoming ? "Bidding opens in" : "Event time remaining"}</span>
          <span className="mt-1 block font-mono text-3xl font-semibold tabular-nums" aria-label="Event countdown">{countdown(closed ? 0 : (upcoming ? start : end) - clock)}</span>
          <span className="mt-2 block text-xs text-emerald-50/85">{room.lots.length} lots · {leadingCount} leading</span>
        </div>
      </header>

      {connection === "reconnecting" && <Alert variant="warning">Connection interrupted. Bidding will resume when the latest prices and deadlines load.</Alert>}
      {room.notice && (
        <Alert key={room.notice.id} variant="info" className="space-y-1">
          <div className="flex flex-wrap justify-between gap-2"><p className="font-semibold">Auction announcement</p><p className="text-xs">{formatAuctionTime(new Date(room.notice.postedAt), room.timezone)}</p></div>
          <p className="whitespace-pre-wrap break-words">{room.notice.message}</p>
        </Alert>
      )}
      {room.status === "RESULT_DECLARED" && <Alert variant="success">Results declared. <Link href="/vendor/won" className="font-semibold underline">View your awards</Link>.</Alert>}

      <section className={styles.board} aria-labelledby="lot-board-title">
        <div className={styles.toolbar}>
          <div>
            <h2 id="lot-board-title" className="text-base font-semibold">Bidding lots</h2>
            <p className="mt-1 text-xs text-[var(--color-text-muted)]" aria-live="polite">{openCount} open · {matchingLots.length} matching</p>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Input aria-label="Search lots" className="min-w-36 flex-1 sm:w-52" type="search" value={query} placeholder="Search lot number or item" onChange={(event) => { setQuery(event.target.value); setPage(0); }} />
            <Select aria-label="Filter lot status" className="w-auto flex-1 sm:flex-none" value={filter} onChange={(event) => {
              setFilter(event.target.value as LotFilter);
              setPage(0);
            }}>
              <option value="all">All lots</option>
              <option value="open">Open</option>
              <option value="leading">Leading</option>
              <option value="outbid">Outbid</option>
              <option value="closed">Closed</option>
            </Select>
          </div>
        </div>
        {room.autoExtension && !closed && (
          <p className={styles.extension}>
            A bid in the last {room.autoExtension.windowMinutes} min can extend its lot by {room.autoExtension.addMinutes} min{room.autoExtension.maximumExtensions !== null ? ` · ${room.autoExtension.maximumExtensions} automatic extensions maximum` : ""}.
          </p>
        )}
        {shown.length > 0 ? (
          <div className={styles.scroller} role="region" aria-label="Auction lot table" tabIndex={0}>
            <table className={styles.table} role="table" aria-labelledby="lot-board-title">
              <colgroup><col className={styles.lotColumn} /><col className={styles.mineColumn} /><col className={styles.priceColumn} /><col className={styles.nextColumn} /><col className={styles.bidColumn} /><col className={styles.clockColumn} /></colgroup>
              <thead><tr>
                <th scope="col">Lot / item</th><th scope="col">My last bid</th><th scope="col">{reverse ? "Lowest bid" : "Highest bid"}</th>
                <th scope="col">Bid to Win</th><th scope="col">Bid controls</th><th scope="col">Lot timing</th>
              </tr></thead>
              <tbody>
                {shown.map((lot) => <LotBidRow key={lot.id} lot={lot} auctionId={room.id} currency={room.currency} reverse={reverse}
                  timezone={room.timezone} start={start} clock={clock} active={active && !lotIsClosed(lot)} closed={lotIsClosed(lot)} upcoming={upcoming} afterUpdate={afterUpdate} />)}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4"><EmptyState title="No matching lots" description="Adjust the search or status filter to see other lots." /></div>
        )}
        {matchingLots.length > lotsPerPage && <nav className={styles.pagination} aria-label="Lot pages">
          <span className="text-sm text-[var(--color-text-muted)]">{firstLot + 1}–{firstLot + shown.length} of {matchingLots.length} lots</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</Button>
            <Button variant="outline" size="sm" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}>Next</Button>
          </div>
        </nav>}
      </section>
    </section>
  );
}

type BidResponse = { error?: string; reference?: string; amount?: string };

const LotBidRow = memo(function LotBidRow({ lot, auctionId, currency, reverse, timezone, start, clock, active, closed, upcoming, afterUpdate }: {
  lot: Lot; auctionId: string; currency: string; reverse: boolean; timezone: string; start: number; clock: number;
  active: boolean; closed: boolean; upcoming: boolean; afterUpdate: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [state, action, pending] = useActionState<BidResponse, FormData>(async (_previous, formData) => {
    const bidToWin = formData.get("mode") === "bid-to-win";
    try {
      const response = await fetch(`/api/vendor/live/${auctionId}/bid`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lotId: lot.id, amount: formData.get("amount"), mode: bidToWin ? "bid-to-win" : undefined }),
        signal: AbortSignal.timeout(15_000),
      });
      const result: BidResponse = await response.json();
      if (response.ok) setAmount("");
      if (response.ok || bidToWin) afterUpdate();
      return result;
    } catch {
      return { error: "The bid could not be confirmed. Check My Bids before retrying." };
    }
  }, {});
  const lotEnd = Date.parse(lot.endsAt);
  const timeLeft = (upcoming ? start : lotEnd) - clock;
  const closingSoon = !upcoming && !closed && timeLeft <= 60_000;
  const status = closed ? "Closed" : upcoming ? "Upcoming" : "Live";

  return (
    <tr className={styles.row} role="row" data-leading={lot.leading || undefined}>
      <th className={styles.item} scope="row" role="rowheader">
        <span className={styles.code}>Lot {lot.lotNumber}</span>
        <span className="mt-1 block break-words text-sm font-semibold">{lot.name}</span>
        <span className="mt-1 block text-xs text-[var(--color-text-muted)]">{lot.quantity} {lot.unit}</span>
        <span className="mt-2 block text-xs text-[var(--color-text-muted)]">Start {displayPrice(lot.startingPrice)} · {reverse ? "Min. decrement" : "Min. increment"} {displayPrice(lot.bidStep)}</span>
      </th>
      <td className={styles.mine} role="cell">
        <span className={styles.mobileLabel}>My last bid</span>
        <span className={styles.amount}>{displayPrice(lot.myLastBid)}</span>
        <span className="mt-1 block text-xs text-[var(--color-text-muted)]">{lot.myRank ? `Rank ${lot.myRank}` : "No bid yet"}</span>
        {lot.myRank && <Badge className="mt-2" variant={lot.leading ? "success" : "warning"}>{lot.leading ? "Leading" : "Outbid"}</Badge>}
      </td>
      <td className={styles.price} role="cell">
        <span className={styles.mobileLabel}>{reverse ? "Lowest bid" : "Highest bid"}</span>
        <span className={`${styles.amount} ${styles.leaderAmount}`}>{displayPrice(lot.leadingBid)}</span>
        <span className="mt-1 block text-xs text-[var(--color-text-muted)]">{lot.bidCount} {lot.bidCount === 1 ? "bid" : "bids"}</span>
      </td>
      <td className={styles.next} role="cell">
        <span className={styles.mobileLabel}>Bid to Win</span>
        {!closed && lot.bidToWin ? (
          <form action={action}>
            <input type="hidden" name="mode" value="bid-to-win" />
            <input type="hidden" name="amount" value={lot.bidToWin} />
            <button className={styles.nextBid} type="submit" disabled={!active || pending}
              aria-label={`Bid to Win at ${currency} ${lot.bidToWin} for lot ${lot.lotNumber}`}>
              <span className={styles.amount}>{displayPrice(lot.bidToWin)}</span>
              <span className="block text-xs">{pending ? "Submitting…" : "Bid to Win ↗"}</span>
            </button>
          </form>
        ) : !closed && lot.leading ? (
          <span className="text-xs font-medium text-[var(--color-success)]">Already leading</span>
        ) : <span className={styles.amount}>—</span>}
      </td>
      <td className={styles.controls} role="cell">
        <span className={styles.mobileLabel}>Bid controls</span>
        {closed ? <span className="text-sm text-[var(--color-text-muted)]">Bidding ended</span> : (
          <>
            <form action={action} className="flex items-center gap-2">
              <Input aria-label={`Bid amount in ${currency} for lot ${lot.lotNumber}`} className="min-w-0 flex-1 tabular-nums" name="amount"
                inputMode="decimal" type="text" maxLength={19} required disabled={!active || pending} placeholder={currency}
                value={amount} onChange={(event) => setAmount(event.target.value)} />
              <Button size="sm" type="submit" disabled={!active || pending}>{pending ? "Sending…" : "Place bid"}</Button>
            </form>
            <ProxyBidControls auctionId={auctionId} lot={lot} reverse={reverse} currency={currency} active={active} afterUpdate={afterUpdate} />
          </>
        )}
        {state.error && <p className="mt-2 break-words text-xs text-[var(--color-danger)]" role="alert">{state.error}</p>}
        {state.reference && <p className="mt-2 text-xs text-[var(--color-success)]" role="status">Bid accepted{state.amount ? ` at ${currency} ${displayPrice(state.amount)}` : ""} · <Link href="/vendor/bids" className="underline">View receipt</Link></p>}
      </td>
      <td className={styles.timing} role="cell">
        <span className={styles.mobileLabel}>Lot timing</span>
        <Badge variant={closed ? "neutral" : closingSoon ? "warning" : upcoming ? "primary" : "success"}>{status}</Badge>
        <span className={`${styles.amount} mt-1 block font-mono ${closingSoon ? "text-[var(--color-warning)]" : ""}`}>{countdown(closed ? 0 : timeLeft)}</span>
        <span className="mt-1 block text-xs text-[var(--color-text-muted)]">Closes {formatAuctionTime(new Date(lotEnd), timezone)}</span>
      </td>
    </tr>
  );
});

function ProxyBidControls({ auctionId, lot, reverse, currency, active, afterUpdate }: {
  auctionId: string; lot: Lot; reverse: boolean; currency: string; active: boolean; afterUpdate: () => void;
}) {
  const [state, action, pending] = useActionState<{ error?: string; saved?: boolean }, FormData>(async (_previous, formData) => {
    try {
      const response = await fetch(`/api/vendor/live/${auctionId}/bid`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lotId: lot.id, mode: "proxy", amount: formData.has("disable") ? null : formData.get("limit") }),
        signal: AbortSignal.timeout(15_000),
      });
      const result = await response.json();
      if (response.ok) afterUpdate();
      return result;
    } catch {
      return { error: "Check the displayed Auto Bid limit before retrying." };
    }
  }, {});
  return (
    <details className="mt-2 rounded-lg border border-[var(--color-border)] px-2.5 py-1.5">
      <summary className="cursor-pointer text-xs font-semibold text-[var(--color-brand-text)]">
        Auto Bid {lot.proxyLimit && `· ${currency} ${displayPrice(lot.proxyLimit)}`}
      </summary>
      <p className="mt-2 text-xs text-[var(--color-text-muted)]">
        {reverse ? "Auto Bid can lower your bid by the lot decrement down to your private floor."
          : "Auto Bid can raise your bid by the lot increment up to your private ceiling."}
      </p>
      <form action={action} className="mt-2 space-y-2">
        <label className="block space-y-1 text-xs font-medium">
          <span>{reverse ? "Minimum price" : "Maximum price"} ({currency})</span>
          <Input className="h-8" key={lot.proxyLimit ?? "new"} name="limit" defaultValue={lot.proxyLimit ?? ""} inputMode="decimal" maxLength={19} required disabled={!active || pending} />
        </label>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="outline" size="sm" type="submit" disabled={!active || pending}>{pending ? "Saving…" : "Save limit"}</Button>
          {lot.proxyLimit && <Button variant="ghost" size="sm" type="submit" name="disable" value="yes" formNoValidate disabled={!active || pending}>Turn off</Button>}
        </div>
      </form>
      {state.error && <p className="mt-2 break-words text-xs text-[var(--color-danger)]" role="alert">{state.error}</p>}
      {state.saved && <p className="mt-2 text-xs text-[var(--color-success)]" role="status">Auto Bid settings saved.</p>}
    </details>
  );
}
