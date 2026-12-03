import assert from "node:assert/strict";
import test from "node:test";

import { formatAuctionTimeInput } from "../../lib/auction-schedule.ts";
import { prisma } from "../../lib/prisma.ts";
import { updateAdminLiveAuction, updateEventSchedule } from "../../services/admin-live-auctions.ts";
import { createDraftAuction, importDraftSubEvents } from "../../services/auction-drafts.ts";
import { parseSubEventCsv, subEventCsvTemplate } from "../../services/sub-event-csv.ts";

test("event workspace imports lots and changes schedules and selected closures atomically", async () => {
  const [client, admin] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: "client@example.test" } }),
    prisma.user.findUniqueOrThrow({ where: { email: "admin@example.test" } }),
  ]);
  const actor = { ...admin, mustChangePassword: false };
  const future = Date.now() + 3_600_000;
  const { id } = await createDraftAuction(client, {
    title: "Admin event operations", category: "Test", type: "FORWARD", visibility: "PRIVATE", participationType: "OPEN",
    scheduledStartAt: new Date(future), endAt: new Date(future + 2_400_000), timezone: "Asia/Kolkata", currency: "INR",
    bidStepAmount: 10, emdRequired: false, autoExtensionEnabled: false, items: [],
  });
  const revision = async () => (await prisma.auction.findUniqueOrThrow({ where: { id } })).updatedAt.toISOString();
  try {
    const header = subEventCsvTemplate.split("\r\n")[0];
    const rows = parseSubEventCsv([header, ...Array.from({ length: 300 }, (_, index) => `L${index + 1},"Steel, grade A",5,kg,1000,,18,Lot ${index + 1}`)].join("\r\n"));
    assert.equal(rows[0].name, "Steel, grade A");
    assert.equal(await importDraftSubEvents(actor, id, await revision(), rows), 300);
    await assert.rejects(importDraftSubEvents(actor, id, await revision(), [rows[0], { ...rows[1], lotNumber: "new-no" }]), /already exists/);
    assert.equal(await prisma.auctionItem.count({ where: { auctionId: id } }), 300);
    assert.equal((await prisma.auctionItem.findFirstOrThrow({ where: { auctionId: id } })).gstRate?.toString(), "18");

    const startsAt = new Date(future + 600_000);
    const endsAt = new Date(future + 3_000_000);
    const [first, second] = await prisma.auctionItem.findMany({ where: { auctionId: id }, orderBy: { lotNumber: "asc" }, take: 2 });
    await prisma.auctionItem.update({ where: { id: first.id }, data: { biddingEndsAt: new Date(future + 2_100_000) } });
    await updateEventSchedule(actor, id, {
      start: formatAuctionTimeInput(startsAt, "Asia/Kolkata"), end: formatAuctionTimeInput(endsAt, "Asia/Kolkata"),
      timezone: "Asia/Kolkata", updatedAt: await revision(), reason: "Move the event to the confirmed slot",
      autoExtensionEnabled: true, triggerMinutes: 3, durationMinutes: 1, maximumExtensions: 4,
    });
    const scheduled = await prisma.auction.update({ where: { id }, data: { status: "PUBLISHED" } });
    assert.equal(scheduled.scheduledStartAt.getTime(), startsAt.getTime());
    assert.equal(scheduled.extensionTriggerMinutes, 3);
    assert.equal(scheduled.extensionDurationMinutes, 1);
    assert.equal((await prisma.auctionItem.findUniqueOrThrow({ where: { id: first.id } })).biddingEndsAt?.getTime(), future + 2_700_000);

    const target = new Date(endsAt.getTime() + 600_000);
    await updateAdminLiveAuction(actor, id, {
      type: "extend-to", lotIds: [first.id], closesAt: formatAuctionTimeInput(target, "Asia/Kolkata"), reason: "Extend selected lot only",
    }, "event-operations-test");
    const [extended, untouched] = await Promise.all([first, second].map((lot) => prisma.auctionItem.findUniqueOrThrow({ where: { id: lot.id } })));
    assert.equal(extended.biddingEndsAt?.getTime(), target.getTime());
    assert.equal(untouched.biddingEndsAt?.getTime(), endsAt.getTime());
    const after = await prisma.auction.findUniqueOrThrow({ where: { id } });
    assert.equal(after.scheduledEndAt.getTime(), target.getTime());
    assert.equal(after.status, "PUBLISHED");
    await assert.rejects(updateAdminLiveAuction(actor, id, {
      type: "extend-to", lotIds: [first.id], closesAt: formatAuctionTimeInput(endsAt, "Asia/Kolkata"), reason: "Invalid shorter deadline",
    }), /after every selected lot/);
  } finally {
    await prisma.auditLog.deleteMany({ where: { entityId: id } });
    await prisma.auction.delete({ where: { id } });
    await prisma.$disconnect();
  }
});
