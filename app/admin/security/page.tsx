import Link from "next/link";

import { Alert, Badge, Card, EmptyState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { requirePortalAccess } from "@/lib/auth";
import { adminSecurityNotMigrated } from "@/lib/auth/admin-sessions";
import { getSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";

const displayTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
});

export default async function AdminSecurityPage() {
  const user = await requirePortalAccess("admin");
  const session = await getSession();
  const credentials = await prisma.user.findUniqueOrThrow({
    where: { id: user.id }, select: { passwordChangedAt: true },
  });
  const records = await Promise.all([
    prisma.adminIdentity.findUnique({ where: { userId: user.id }, select: { username: true } }),
    prisma.adminSession.findMany({
      where: {
        userId: user.id, revokedAt: null, expiresAt: { gt: new Date() },
        createdAt: credentials.passwordChangedAt ? { gte: credentials.passwordChangedAt } : undefined,
      },
      select: { id: true, browser: true, platform: true, device: true, createdAt: true, lastSeenAt: true, expiresAt: true },
      orderBy: [{ lastSeenAt: "desc" }, { id: "desc" }],
    }),
  ]).catch((error: unknown) => {
    if (adminSecurityNotMigrated(error)) return null;
    throw error;
  });

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">Account security</h1>
        <p className="text-sm text-slate-600">Manage your password and review your signed-in devices.</p>
      </header>
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Password</h2>
          {records?.[0] && <p className="mt-1 text-sm text-slate-600">Login ID <strong>{records[0].username}</strong></p>}
          <p className="mt-1 text-sm text-slate-600">Changing your password signs out your other sessions.</p>
        </div>
        <Link className="rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--color-primary-strong)]" href="/change-password">
          Change password
        </Link>
      </Card>
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Signed-in devices</h2>
        <p className="text-sm text-slate-600">Device, browser and operating system are estimated from the browser. All times are IST.</p>
        {!records ? <Alert>Device tracking becomes available after the database update.</Alert>
          : <>
            {!session?.sessionId && <Alert>Sign out and sign in again to register this browser.</Alert>}
            {records[1].length ? (
              <Card className="overflow-x-auto p-0">
                <Table>
                  <TableHeader><TableRow>
                    {["Device", "Browser", "Signed in", "Last active", "Expires"].map((label) => <TableHead key={label} scope="col">{label}</TableHead>)}
                  </TableRow></TableHeader>
                  <TableBody>
                    {records[1].map((device) => <TableRow key={device.id}>
                      <TableCell>
                        <p className="font-medium">{device.device}</p>
                        <p className="text-sm text-slate-600">{device.platform}</p>
                        {device.id === session?.sessionId && <Badge variant="success" className="mt-1">This browser</Badge>}
                      </TableCell>
                      <TableCell>{device.browser}</TableCell>
                      <TableCell>{displayTime.format(device.createdAt)}</TableCell>
                      <TableCell>{displayTime.format(device.lastSeenAt)}</TableCell>
                      <TableCell>{displayTime.format(device.expiresAt)}</TableCell>
                    </TableRow>)}
                  </TableBody>
                </Table>
              </Card>
            ) : <EmptyState title="No tracked sessions" description="Your new sign-ins will appear here." />}
          </>}
      </div>
    </section>
  );
}
