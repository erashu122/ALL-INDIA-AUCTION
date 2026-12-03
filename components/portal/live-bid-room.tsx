"use client";

import Link from "next/link";
import { memo, useActionState, useEffect, useRef, useState } from "react";

import { Alert, Badge, Button, Card, EmptyState, Input } from "@/components/ui";
import { formatAuctionTime } from "@/lib/auction-schedule";
import type { VendorBidRoom } from "@/services/live-auctions";

function countdown(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const hours = Math.floor(seconds / 3600);
  return [hours, Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

export function LiveBidRoom({ room: initialRoom }: { room: VendorBidRoom }) {
  const [room, setRoom] = useState(initialRoom);
  const [clock, setClock] = useState(initialRoom.serverTime);
  const [connection, setConnection] = useState<"connected" | "reconnecting" | "unavailable">("connected");
  const clockBase = useRef({ time: initialRoom.serverTime, receivedAt: 0 });
  const start = Date.parse(room.startsAt);
  const end = Date.parse(room.endsAt);
  const upcoming = clock < start;
  const active = room.biddingOpen && clock < end && connection === "connected";
  const finished = ["CLOSED", "RESULT_DECLARED", "COMPLETED"].includes(room.status);
  const unavailable = connection === "unavailable";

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
        setConnection("connected");
      } catch {
        if (!stopped) setConnection("reconnecting");
      } finally {
        window.clearTimeout(timeout);
        request = undefined;
      }
    }

    const refresh = window.setInterval(() => void refreshSnapshot(), 2500);
    const onVisibilityChange = () => void refreshSnapshot();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      stopped = true;
      request?.abort();
      window.clearInterval(refresh);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [finished, initialRoom.id, unavailable]);

  if (unavailable) {
    return <Alert variant="warning">This bid room is unavailable. <Link className="underline" href="/vendor/live">Return to live auctions</Link>.</Alert>;
  }

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/vendor/live" className="text-sm font-medium text-teal-800 hover:underline">Live auctions</Link>
        <Link href="/vendor/bids" className="text-sm font-medium text-teal-800 hover:underline">My bids</Link>
      </div>
      <header className="grid gap-5 rounded-2xl bg-slate-950 p-6 text-white sm:grid-cols-[1fr_auto] sm:p-8">
        <div>
          <p className="text-sm text-teal-200">{room.auctionNumber}</p>
          <h1 className="mt-2 text-2xl font-semibold sm:text-3xl">{room.title}</h1>
          <p className="mt-2 text-sm text-slate-300">
            {room.type === "FORWARD" ? "Forward auction · Higher bids lead" : "Reverse auction · Lower bids lead"}
          </p>
          <p className="mt-4 text-sm text-slate-300">Final close {formatAuctionTime(new Date(end), room.timezone)} · {room.lots.length} lots</p>
        </div>
        <div className="self-start rounded-xl border border-slate-700 bg-slate-900 px-5 py-4">
          <p className="text-sm text-slate-300">{upcoming && !finished ? "Opens in" : !finished && clock < end ? "Time remaining" : "Bidding closed"}</p>
          <p className="mt-1 font-mono text-3xl font-semibold tabular-nums text-teal-200">
            {countdown(finished ? 0 : (upcoming ? start : end) - clock)}
          </p>
        </div>
      </header>
      {connection === "reconnecting" && <Alert variant="warning">Connection interrupted. Waiting for the latest bid and deadline updates.</Alert>}
      {room.notice && (
        <Alert key={room.notice.id} variant="info" className="space-y-1">
          <p className="font-semibold">Auction announcement</p>
          <p className="whitespace-pre-wrap break-words">{room.notice.message}</p>
          <p className="text-sm">{formatAuctionTime(new Date(room.notice.postedAt), room.timezone)}</p>
        </Alert>
      )}
      {room.status === "RESULT_DECLARED" && (
        <Alert variant="success">
          Results declared. <Link href="/vendor/won" className="font-semibold underline">View your awards</Link>
        </Alert>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {room.lots.map((lot) => (
          <LotBidCard key={lot.id} room={room} lot={lot} active={active && clock < Date.parse(lot.endsAt)}
            closed={finished || clock >= Date.parse(lot.endsAt)} />
        ))}
      </div>
      {!room.lots.length && <EmptyState title="No active lots" description="Auction lots will appear here when available." />}
    </section>
  );
}

type LiveBidResponse = { error?: string; reference?: string };

const LotBidCard = memo(function LotBidCard({ room, lot, active, closed }: {
  room: VendorBidRoom;
  lot: VendorBidRoom["lots"][number];
  active: boolean;
  closed: boolean;
}) {
  const [amount, setAmount] = useState("");
  const [state, action, pending] = useActionState<LiveBidResponse, FormData>(async (_previous, formData) => {
    try {
      const response = await fetch(`/api/vendor/live/${room.id}/bid`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lotId: lot.id, amount: formData.get("amount") }),
        signal: AbortSignal.timeout(15_000),
      });
      const result: LiveBidResponse = await response.json();
      if (response.ok) setAmount("");
      return result;
    } catch {
      return { error: "The bid could not be confirmed. Check My Bids before retrying." };
    }
  }, {});
  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-slate-600">Lot {lot.lotNumber}</p>
          <h2 className="mt-1 text-lg font-semibold">{lot.name}</h2>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {closed && <Badge variant="neutral">Closed</Badge>}
          {lot.leading && <Badge variant="success">You lead</Badge>}
        </div>
      </div>
      <p className="text-sm text-slate-600">Closes {formatAuctionTime(new Date(lot.endsAt), room.timezone)} · {lot.bidCount} bids</p>
      <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4">
        <div>
          <dt className="text-sm text-slate-600">{lot.leadingBid ? "Leading bid" : "Opening price"}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">
            {lot.leadingBid || lot.startingPrice ? `${room.currency} ${lot.leadingBid ?? lot.startingPrice}` : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-slate-600">Minimum bid step</dt>
          <dd className="mt-1 text-sm font-semibold tabular-nums">{lot.bidStep ? `${room.currency} ${lot.bidStep}` : "—"}</dd>
        </div>
      </dl>
      {active && (
        <form action={action} className="space-y-3">
          {lot.nextBid && (
            <button type="button" className="text-sm font-semibold text-teal-800 hover:underline" disabled={pending}
              onClick={() => setAmount(lot.nextBid ?? "")}>
              Use next bid of {room.currency} {lot.nextBid}
            </button>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-1 space-y-1 text-sm font-medium">
              <span>Bid amount ({room.currency})</span>
              <Input name="amount" inputMode="decimal" type="text" maxLength={19} required disabled={pending}
                value={amount} onChange={(event) => setAmount(event.target.value)} />
            </label>
            <Button type="submit" disabled={pending}>{pending ? "Submitting…" : "Place bid"}</Button>
          </div>
        </form>
      )}
      {state.error && <Alert variant="danger">{state.error}</Alert>}
      {state.reference && <Alert variant="success">Bid accepted. See My Bids for your receipt.</Alert>}
      {active && <ProxyBidControls auctionId={room.id} lot={lot} reverse={room.type === "REVERSE"} currency={room.currency} />}
    </Card>
  );
});

function ProxyBidControls({ auctionId, lot, reverse, currency }: {
  auctionId: string; lot: VendorBidRoom["lots"][number]; reverse: boolean; currency: string;
}) {
  const [state, action, pending] = useActionState<{ error?: string; saved?: boolean }, FormData>(async (_previous, formData) => {
    try {
      const response = await fetch(`/api/vendor/live/${auctionId}/bid`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lotId: lot.id, mode: "proxy", amount: formData.has("disable") ? null : formData.get("limit") }),
        signal: AbortSignal.timeout(15_000),
      });
      return await response.json();
    } catch {
      return { error: "Check the displayed proxy limit before retrying." };
    }
  }, {});
  return (
    <details className="border-t border-slate-200 pt-3">
      <summary className="cursor-pointer text-sm font-semibold text-teal-800">
        Proxy bidding {lot.proxyLimit && `· Your limit ${currency} ${lot.proxyLimit}`}
      </summary>
      <p className="mt-2 text-sm text-slate-600">The system bids on your behalf within your private {reverse ? "minimum price" : "maximum price"}.</p>
      <form action={action} className="mt-3 flex flex-wrap items-end gap-3">
        <label className="min-w-40 flex-1 space-y-1 text-sm font-medium">
          <span>{reverse ? "Minimum price" : "Maximum price"} ({currency})</span>
          <Input key={lot.proxyLimit ?? "new"} name="limit" defaultValue={lot.proxyLimit ?? ""} inputMode="decimal" maxLength={19} required />
        </label>
        <Button variant="outline" type="submit" disabled={pending}>{pending ? "Saving…" : "Save limit"}</Button>
        {lot.proxyLimit && <Button variant="ghost" type="submit" name="disable" value="yes" formNoValidate disabled={pending}>Turn off</Button>}
      </form>
      {state.error && <Alert className="mt-3" variant="danger">{state.error}</Alert>}
      {state.saved && <p role="status" className="mt-2 text-sm text-teal-800">Proxy settings saved.</p>}
    </details>
  );
}
