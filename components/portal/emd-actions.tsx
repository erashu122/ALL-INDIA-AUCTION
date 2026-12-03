"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";

import { Alert, Button, Input } from "@/components/ui";
import type { EmdCommand } from "@/services/emd";

const commands = {
  submit: { label: "Submit transfer reference", field: "Bank transfer reference", maxLength: 80 },
  verify: { label: "Verify deposit", field: "", maxLength: 0 },
  reject: { label: "Reject deposit", field: "Rejection reason", maxLength: 500 },
  refund: { label: "Record completed refund", field: "Refund transfer reference", maxLength: 80 },
} satisfies Record<EmdCommand, { label: string; field: string; maxLength: number }>;

export function EmdAction({ id, command }: { id: string; command: EmdCommand }) {
  const router = useRouter();
  const config = commands[command];
  const [state, action, pending] = useActionState<{ error?: string; saved?: boolean }, FormData>(async (_previous, formData) => {
    try {
      const response = await fetch(`/api/emd/${id}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command, detail: formData.get("detail") }), signal: AbortSignal.timeout(15_000),
      });
      const result = await response.json();
      if (!response.ok) return { error: result.error };
      router.refresh();
      return { saved: true };
    } catch {
      return { error: "Could not confirm the update. Refresh the page to check its status." };
    }
  }, {});

  return (
    <form action={action} className="space-y-2">
      {config.field && (
        <label className="block space-y-1 text-sm font-medium">
          <span>{config.field}</span>
          <Input name="detail" maxLength={config.maxLength} required disabled={pending || state.saved} />
        </label>
      )}
      <Button type="submit" size="sm" variant={command === "reject" ? "danger" : "outline"} disabled={pending || state.saved}>
        {pending ? "Saving…" : state.saved ? "Saved" : config.label}
      </Button>
      {state.error && <Alert variant="danger">{state.error}</Alert>}
    </form>
  );
}
