import { prisma } from "@/lib/prisma";

export const publicSupportContactId = 1;

export async function getPublicSupportContact() {
  const contact = await prisma.publicSupportContact.findUnique({
    where: { id: publicSupportContactId },
    select: { email: true, phone: true },
  });
  return contact ?? { email: process.env.SUPPORT_EMAIL?.trim() || null, phone: null };
}
