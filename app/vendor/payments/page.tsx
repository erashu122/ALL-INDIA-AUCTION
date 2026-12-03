import Link from "next/link";

import { EmdRecordList } from "@/components/portal/emd-record-list";
import { Alert } from "@/components/ui";
import { requirePortalAccess } from "@/lib/auth";
import { EmdError, listEmdRecords } from "@/services/emd";
import { reportPageIndex } from "@/services/admin-reports";

export default async function VendorPaymentsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requirePortalAccess("vendor");
  const page = reportPageIndex((await searchParams).page);
  const result = await listEmdRecords(user, { offset: page * 50 }).catch((error: unknown) => {
    if (error instanceof EmdError) return error;
    throw error;
  });
  return (
    <section className="mx-auto max-w-5xl space-y-5">
      <header>
        <h1 className="text-2xl font-semibold">My EMD deposits</h1>
        <p className="mt-2 text-sm text-slate-600">Submit the reference for a completed deposit and track verification or refund status.</p>
      </header>
      {result instanceof EmdError ? <Alert variant="warning">{result.message}</Alert> : (
        <>
          <EmdRecordList admin={false} records={result.records.slice(0, 50)} />
          <nav aria-label="Deposit pages" className="flex gap-5 text-sm font-medium text-teal-800">
            {page > 0 && <Link href={`/vendor/payments?page=${page}`}>Previous page</Link>}
            {result.records.length > 50 && <Link href={`/vendor/payments?page=${page + 2}`}>Next page</Link>}
          </nav>
        </>
      )}
    </section>
  );
}
