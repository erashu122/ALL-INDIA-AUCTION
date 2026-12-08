import Link from "next/link";
import { Card } from "@/components/ui";
import { getPublicSupportContact } from "@/lib/support-contact";

export const dynamic = "force-dynamic";

export default async function ContactPage() {
  const { email, phone } = await getPublicSupportContact();
  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-12">
      <h1 className="text-3xl font-semibold">Contact and account help</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">Auction questions</h2>
          <p className="text-sm text-slate-600">For questions about lots, participation or EMD, review the auction documents and follow the contact instructions provided by the organizer.</p>
          <Link className="font-medium text-teal-800 hover:underline" href="/auctions">Find an auction</Link>
        </Card>
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">Account help</h2>
          <p className="text-sm text-slate-600">Use your registered email to reset your password.</p>
          <Link className="block font-medium text-teal-800 hover:underline" href="/forgot-password">Reset password</Link>
          {email && <a className="block font-medium text-teal-800 hover:underline" href={`mailto:${email}`}>{email}</a>}
          {phone && <a className="block font-medium text-teal-800 hover:underline" href={`tel:${phone.replace(/[^+\d]/g, "")}`}>{phone}</a>}
        </Card>
      </div>
    </main>
  );
}
