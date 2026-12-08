import { requirePortalAccess } from "@/lib/auth";
import { getPublicSupportContact } from "@/lib/support-contact";
import { SettingsWorkspace } from "./settings-workspace";

export default async function AdminSettingsPage() {
  await requirePortalAccess("admin");
  return <SettingsWorkspace supportContact={await getPublicSupportContact()} />;
}
