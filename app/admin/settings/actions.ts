"use server";

import { revalidatePath } from "next/cache";

import { getAuthenticatedUser } from "@/lib/auth";
import { roleHasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { publicSupportContactId } from "@/lib/support-contact";

type ContactResult = { error?: string; success?: string };

export async function saveSupportContact(_state: ContactResult, form: FormData): Promise<ContactResult> {
  const actor = await getAuthenticatedUser();
  if (!actor || actor.mustChangePassword || (actor.role !== "ADMIN" && actor.role !== "SUPER_ADMIN")
    || !roleHasPermission(actor.role, "SETTINGS:UPDATE")) {
    return { error: "Admin settings access is required." };
  }

  const email = form.get("email");
  const phone = form.get("phone");
  if (typeof email !== "string" || typeof phone !== "string") {
    return { error: "Enter a valid email address and phone number." };
  }
  const contact = { email: email.trim() || null, phone: phone.trim() || null };
  if (contact.email && (contact.email.length > 254 || !/^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(contact.email))) {
    return { error: "Enter a valid support email address." };
  }
  if (contact.phone && (!/^\+?[\d ().-]+$/.test(contact.phone) || contact.phone.length > 30
    || contact.phone.replace(/\D/g, "").length < 7)) {
    return { error: "Enter a valid support phone number." };
  }

  try {
    await prisma.publicSupportContact.upsert({
      where: { id: publicSupportContactId },
      create: { id: publicSupportContactId, ...contact },
      update: contact,
    });
  } catch (error) {
    console.error("Unable to save public support contact:", error);
    return { error: "The contact details could not be saved. Try again." };
  }

  revalidatePath("/admin/settings");
  revalidatePath("/contact");
  return { success: "Public support contact saved." };
}
