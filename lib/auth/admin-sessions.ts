import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { Role } from "@/types/permissions";
import { describeDevice } from "./device";

export const isAdminRole = (role: Role) => role === "ADMIN" || role === "SUPER_ADMIN";
export const adminSecurityNotMigrated = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2021";

export async function recordAdminSession(userId: string, userAgent: string, issuedAtMs: number, expiresAt: number) {
  try {
    const { id } = await prisma.adminSession.create({
      data: { userId, ...describeDevice(userAgent), createdAt: new Date(issuedAtMs), expiresAt: new Date(expiresAt * 1000) },
      select: { id: true },
    });
    return id;
  } catch (error) {
    // Existing email sign-in can remain available while this additive migration rolls out.
    if (adminSecurityNotMigrated(error)) return undefined;
    throw error;
  }
}

export async function checkAdminSession(id: string, userId: string) {
  const now = new Date();
  const where = { id, userId, revokedAt: null, expiresAt: { gt: now } };
  const row = await prisma.adminSession.findFirst({ where, select: { lastSeenAt: true } });
  if (!row) return false;
  const cutoff = new Date(now.getTime() - 5 * 60 * 1000);
  if (row.lastSeenAt < cutoff) await prisma.adminSession.updateMany({ where: { ...where, lastSeenAt: { lt: cutoff } }, data: { lastSeenAt: now } });
  return true;
}
