import { readFileSync } from "node:fs";
import { hashPassword } from "../lib/auth/password.ts";
import { prisma } from "../lib/prisma.ts";

async function provisionAdmin() {
  const loginId = (process.argv[2] ?? "").trim();
  const username = loginId.toLowerCase();
  const email = (process.argv[3] ?? `${username}@accounts.invalid`).trim().toLowerCase();
  const password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
  if (!/^[a-z][a-z\d._-]{2,47}$/.test(username) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Provide a valid Admin login ID and recovery email.");
  }
  if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72
    || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    throw new Error("Supply a strong temporary password through standard input.");
  }
  try {
    await prisma.user.create({
      data: {
        name: loginId, email, role: "ADMIN", passwordHash: await hashPassword(password), mustChangePassword: true,
        adminIdentity: { create: { username } },
      },
      select: { id: true },
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      throw new Error("That login ID or email already exists. No account was changed.");
    }
    throw error;
  }
  console.log(`Admin login ${loginId} created. A password change is required at first sign-in.`);
}

provisionAdmin().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Could not create the admin account.");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
