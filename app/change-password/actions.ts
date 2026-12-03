"use server";

import { redirect } from "next/navigation";

import { getAuthenticatedUser, getPortalHome } from "@/lib/auth/access";
import { createSession, destroySession } from "@/lib/auth/session";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { prisma } from "@/lib/prisma";

export type ChangePasswordState = {
  success: boolean;
  message: string;
  destination?: string;
};

function isStrongPassword(value: string) {
  return (
    value.length >= 8 &&
    Buffer.byteLength(value, "utf8") <= 72 &&
    /[A-Z]/.test(value) &&
    /[a-z]/.test(value) &&
    /\d/.test(value) &&
    /[^A-Za-z0-9]/.test(value)
  );
}

export async function changePasswordAction(
  _previousState: ChangePasswordState,
  formData: FormData,
): Promise<ChangePasswordState> {
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!password) {
    return {
      success: false,
      message: "Please enter your new password.",
    };
  }

  if (!isStrongPassword(password)) {
    return {
      success: false,
      message:
        "Password must be at least 8 characters and include uppercase, lowercase, number and special character.",
    };
  }

  if (password !== confirmPassword) {
    return {
      success: false,
      message: "Passwords do not match.",
    };
  }

  const user = await getAuthenticatedUser();

  if (!user) {
    redirect("/login");
  }

  try {
    const credentials = await prisma.user.findUnique({
      where: { id: user.id }, select: { passwordHash: true, mustChangePassword: true },
    });
    const currentPassword = String(formData.get("currentPassword") ?? "");
    if (!credentials || (!credentials.mustChangePassword &&
      (!credentials.passwordHash || !currentPassword || !await verifyPassword(currentPassword, credentials.passwordHash)))) {
      return { success: false, message: "Enter your correct current password." };
    }
    const passwordHash = await hashPassword(password);

    const updated = await prisma.user.updateMany({
      where: {
        id: user.id,
        passwordHash: credentials.passwordHash,
      },
      data: {
        passwordHash,
        passwordChangedAt: new Date(),
        mustChangePassword: false,
      },
    });
    if (updated.count !== 1) return { success: false, message: "The password changed in another session. Sign in again." };

    /*
     * passwordChangedAt invalidates the existing session.
     * Destroy it explicitly and create a fresh authenticated session.
     */
    await destroySession();

    await createSession(
      {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        organizationName: user.organizationName,
      },
      true,
    );

    return {
      success: true,
      message: "Your password has been changed successfully.",
      destination: user.role === "ADMIN" || user.role === "SUPER_ADMIN" ? "/admin/security" : getPortalHome(user.role),
    };
  } catch (error) {
    console.error("Change password failed:", error);

    return {
      success: false,
      message:
        "We could not change your password right now. Please try again.",
    };
  }
}
