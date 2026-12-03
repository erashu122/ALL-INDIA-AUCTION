import Link from "next/link";
import { requireRole } from "@/lib/auth/access";

export const dynamic = "force-dynamic";

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) {
    return "A";
  }

  return parts
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

function InfoCard({
  label,
  value,
  description,
}: {
  label: string;
  value: string;
  description?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <p className="text-sm font-medium text-slate-500">{label}</p>

      <p className="mt-2 break-words text-base font-semibold text-slate-900">
        {value || "Not available"}
      </p>

      {description ? (
        <p className="mt-1 text-sm text-slate-500">{description}</p>
      ) : null}
    </div>
  );
}

export default async function AdminProfilePage() {
  const user = await requireRole(["ADMIN", "SUPER_ADMIN"]);

  const name = user.name?.trim() || "Admin User";
  const email = user.email || "Not available";
  const roleLabel =
    user.role === "SUPER_ADMIN" ? "Super Administrator" : "Administrator";
  const organizationName = user.organizationName || "Not assigned";

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="mb-6 flex items-center gap-2 text-sm text-slate-500"
        >
          <Link
            href="/admin"
            className="transition hover:text-teal-700"
          >
            Admin Dashboard
          </Link>

          <span aria-hidden="true">/</span>

          <span className="font-medium text-slate-900">My Profile</span>
        </nav>

        {/* Page heading */}
        <div className="mb-8">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-teal-700">
            Account Management
          </p>

          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            My Profile
          </h1>

          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
            View your administrator account details and account information.
          </p>
        </div>

        {/* Profile header */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="h-2 bg-teal-700" />

          <div className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:p-8">
            <div
              aria-hidden="true"
              className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-2xl font-bold text-teal-800 ring-1 ring-teal-100"
            >
              {getInitials(name)}
            </div>

            <div className="min-w-0 flex-1">
              <h2 className="break-words text-2xl font-bold text-slate-900">
                {name}
              </h2>

              <p className="mt-1 break-words text-sm text-slate-600">
                {email}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 ring-1 ring-teal-100">
                  {roleLabel}
                </span>

                <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-100">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  Authenticated
                </span>
              </div>
            </div>

            <Link
              href="/change-password"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-teal-700 hover:bg-teal-50 hover:text-teal-800"
            >
              Change Password
            </Link>
          </div>
        </section>

        {/* Account information */}
        <section className="mt-8">
          <div className="mb-4">
            <h2 className="text-xl font-bold text-slate-900">
              Account Information
            </h2>

            <p className="mt-1 text-sm text-slate-600">
              Details associated with your current login.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <InfoCard
              label="Full Name"
              value={name}
              description="Name associated with your account."
            />

            <InfoCard
              label="Email Address"
              value={email}
              description="Email associated with your login."
            />

            <InfoCard
              label="Account Role"
              value={roleLabel}
              description="Your current system access role."
            />

            <InfoCard
              label="Organization"
              value={organizationName}
              description="Primary organization associated with your account."
            />

            <InfoCard
              label="Account ID"
              value={user.id}
              description="System-generated user identifier."
            />
          </div>
        </section>

        {/* Security section */}
        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                Account Security
              </h2>

              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                Protect your account by using a strong, unique password.
                Never share your password or authentication details.
              </p>
            </div>

            <Link
              href="/change-password"
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white transition hover:bg-teal-800"
            >
              Update Password
            </Link>
          </div>
        </section>

        {/* Navigation */}
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/admin"
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-slate-900 px-5 py-2 text-sm font-semibold text-white transition hover:bg-slate-700"
          >
            Back to Dashboard
          </Link>

          <Link
            href="/admin/settings"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Admin Settings
          </Link>
        </div>
      </div>
    </main>
  );
}