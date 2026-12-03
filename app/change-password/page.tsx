import { ChangePasswordForm } from "./change-password-form";
import { requireAuthenticatedUser } from "@/lib/auth";

export default async function ChangePasswordPage() {
  const user = await requireAuthenticatedUser();
  return <ChangePasswordForm temporary={Boolean(user.mustChangePassword)} />;
}
