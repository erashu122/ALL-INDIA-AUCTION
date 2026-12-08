"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { ThemeSwitch } from "@/components/layout/theme-switch";
import { saveSupportContact } from "./actions";

type SettingsTab =
  | "general"
  | "auction"
  | "bidding"
  | "notifications"
  | "security"
  | "appearance";

const navigation: {
  id: SettingsTab;
  title: string;
  description: string;
  icon: string;
}[] = [
  {
    id: "general",
    title: "General",
    description: "Platform and organization details",
    icon: "⚙",
  },
  {
    id: "auction",
    title: "Auction Defaults",
    description: "Default auction configuration",
    icon: "▤",
  },
  {
    id: "bidding",
    title: "Bidding Rules",
    description: "Bid steps and auction behaviour",
    icon: "⇅",
  },
  {
    id: "notifications",
    title: "Notifications",
    description: "Email and system notifications",
    icon: "♧",
  },
  {
    id: "security",
    title: "Security",
    description: "Account and access security",
    icon: "♙",
  },
  {
    id: "appearance",
    title: "Appearance",
    description: "Interface preferences",
    icon: "◐",
  },
];

function SectionHeading({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="mb-6 border-b border-slate-200 pb-4">
      <h2 className="text-lg font-bold text-slate-900">{title}</h2>
      <p className="mt-1 text-sm leading-6 text-slate-500">{description}</p>
    </div>
  );
}

function Field({
  label,
  htmlFor,
  description,
  children,
}: {
  label: string;
  htmlFor?: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(220px,1fr)] sm:items-center sm:gap-8">
      <div>
        <label htmlFor={htmlFor} className="text-sm font-semibold text-slate-800">
          {label}
        </label>
        {description ? (
          <p className="mt-1 text-xs leading-5 text-slate-500">
            {description}
          </p>
        ) : null}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function TextInput({
  value,
  onChange,
  placeholder,
  name,
  type = "text",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  name?: string;
  type?: string;
}) {
  return (
    <input
      type={type}
      id={name}
      name={name}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
    />
  );
}

function SelectInput({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  options: string[];
}) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
    >
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
        checked ? "bg-teal-700" : "bg-slate-300"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-5 border-b border-slate-100 py-5 last:border-0">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-800">{title}</p>
        <p className="mt-1 text-sm leading-5 text-slate-500">
          {description}
        </p>
      </div>
      <div className="pt-1">
        <Toggle checked={checked} onChange={onChange} label={title} />
      </div>
    </div>
  );
}

export function SettingsWorkspace({ supportContact }: { supportContact: { email: string | null; phone: string | null } }) {
  const [activeTab, setActiveTab] = useState<SettingsTab>("general");
  const [showNotice, setShowNotice] = useState(false);

  const [settings, setSettings] = useState({
    platformName: "Procurex Auction",
    defaultCurrency: "INR",
    defaultTimezone: "Asia/Kolkata",
    defaultVisibility: "PUBLIC",
    defaultParticipation: "OPEN",
    defaultExtension: "5",
    defaultExtensionLimit: "3",
    forwardBidStep: "100",
    reverseBidStep: "100",
    maxBidMovement: "5",
    gstDefault: "18%",
    emailNotifications: true,
    auctionReminders: true,
    approvalNotifications: true,
    resultNotifications: true,
    paymentNotifications: true,
    securityAlerts: true,
    requireStrongPassword: true,
    notifyLoginActivity: true,
    maintenanceMode: false,
    compactLayout: false,
    showHelpText: true,
  });
  const [supportEmail, setSupportEmail] = useState(supportContact.email ?? "");
  const [supportPhone, setSupportPhone] = useState(supportContact.phone ?? "");
  const [contactResult, contactAction, savingContact] = useActionState(saveSupportContact, {});

  function updateSetting(
    key: keyof typeof settings,
    value: string | boolean,
  ) {
    setSettings((current) => ({
      ...current,
      [key]: value,
    }));
    setShowNotice(false);
  }

  function showPreviewNotice() {
    setShowNotice(true);
  }

  const activeItem = navigation.find((item) => item.id === activeTab);

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
        {/* Breadcrumb */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <nav className="flex items-center gap-2 text-sm text-slate-500">
            <Link href="/admin" className="hover:text-teal-700">
              Admin Dashboard
            </Link>
            <span>/</span>
            <span className="font-medium text-slate-900">Settings</span>
          </nav>

          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Settings workspace
          </span>
        </div>

        {/* Header */}
        <header className="mb-8 flex flex-col gap-5 border-b border-slate-200 pb-7 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-700">
              Administration
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              Platform Settings
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
              Manage platform preferences, auction defaults, bidding
              configuration and account security in one place.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                setActiveTab("general");
                setShowNotice(false);
              }}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              View Overview
            </button>

            <button
              type="button"
              onClick={showPreviewNotice}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800"
            >
              Preview Changes
            </button>
          </div>
        </header>

        {/* Overview cards */}
        <section className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">
                Configuration
              </p>
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-teal-50 text-lg text-teal-800">
                ⚙
              </span>
            </div>
            <p className="mt-4 text-xl font-bold text-slate-900">General</p>
            <p className="mt-1 text-xs text-slate-500">
              Platform preferences
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">
                Auction Setup
              </p>
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-lg text-blue-700">
                ▤
              </span>
            </div>
            <p className="mt-4 text-xl font-bold text-slate-900">
              Auction Defaults
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Default event preferences
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">
                Communications
              </p>
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-lg text-amber-700">
                ♧
              </span>
            </div>
            <p className="mt-4 text-xl font-bold text-slate-900">
              Notifications
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Alert preferences
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">
                Protection
              </p>
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-lg text-emerald-700">
                ♙
              </span>
            </div>
            <p className="mt-4 text-xl font-bold text-slate-900">Security</p>
            <p className="mt-1 text-xs text-slate-500">
              Access and account controls
            </p>
          </div>
        </section>

        {/* Unsaved / non-persistent notice */}
        {showNotice ? (
          <div
            role="status"
            className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900"
          >
            <p className="font-semibold">Preview settings updated</p>
            <p className="mt-1">
              Preview changes apply to this page until you leave or reload it.
            </p>
          </div>
        ) : null}

        {/* Main settings workspace */}
        <div className="grid items-start gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
          {/* Settings navigation */}
          <aside className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="px-3 pb-3 pt-2">
              <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
                Settings Menu
              </p>
            </div>

            <nav className="space-y-1" aria-label="Settings sections">
              {navigation.map((item) => {
                const selected = activeTab === item.id;

                return (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setShowNotice(false);
                    }}
                    aria-current={selected ? "page" : undefined}
                    className={`flex w-full items-start gap-3 rounded-xl p-3 text-left transition ${
                      selected
                        ? "bg-teal-50 text-teal-900 ring-1 ring-teal-100"
                        : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-lg ${
                        selected
                          ? "bg-white text-teal-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {item.icon}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">
                        {item.title}
                      </span>
                      <span className="mt-1 block text-xs leading-5 text-slate-500">
                        {item.description}
                      </span>
                    </span>

                    {selected ? (
                      <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-teal-700" />
                    ) : null}
                  </button>
                );
              })}
            </nav>

            <div className="mt-4 border-t border-slate-100 p-3">
              <Link
                href="/admin"
                className="flex min-h-10 items-center gap-2 text-sm font-semibold text-slate-600 transition hover:text-teal-800"
              >
                <span aria-hidden="true">←</span>
                Back to Dashboard
              </Link>
            </div>
          </aside>

          {/* Active settings panel */}
          <section className="min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-5 py-5 sm:px-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {activeItem?.title}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {activeItem?.description}
                  </p>
                </div>

                <span className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600">
                  Preview
                </span>
              </div>
            </div>

            <div className="p-5 sm:p-7">
              {activeTab === "general" ? (
                <div className="space-y-8">
                  <section>
                    <SectionHeading
                      title="Platform Information"
                      description="Basic identity and contact information for the auction platform."
                    />

                    <Field
                      label="Platform Name"
                      description="Name displayed in the platform interface."
                    >
                      <TextInput
                        value={settings.platformName}
                        onChange={(v) => updateSetting("platformName", v)}
                        placeholder="Enter platform name"
                      />
                    </Field>

                    <form action={contactAction}>
                      <Field
                        label="Support Email"
                        htmlFor="email"
                        description="Published on the Contact page."
                      >
                        <TextInput
                          name="email"
                          value={supportEmail}
                          onChange={setSupportEmail}
                          placeholder="support@example.com"
                          type="email"
                        />
                      </Field>

                      <Field
                        label="Support Phone"
                        htmlFor="phone"
                        description="Contact number displayed to users."
                      >
                        <TextInput
                          name="phone"
                          value={supportPhone}
                          onChange={setSupportPhone}
                          placeholder="Enter support number"
                          type="tel"
                        />
                      </Field>
                      <button type="submit" disabled={savingContact}
                        className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                        {savingContact ? "Saving…" : "Save public support contact"}
                      </button>
                      {contactResult.error && <p className="mt-2 text-sm text-red-700" role="alert">{contactResult.error}</p>}
                      {contactResult.success && <p className="mt-2 text-sm text-teal-800" role="status">{contactResult.success}</p>}
                    </form>
                  </section>

                  <section>
                    <SectionHeading
                      title="Regional Preferences"
                      description="Default currency and timezone for new auction forms."
                    />

                    <Field label="Default Currency">
                      <SelectInput
                        value={settings.defaultCurrency}
                        onChange={(v) => updateSetting("defaultCurrency", v)}
                        options={["INR", "USD", "EUR", "GBP"]}
                      />
                    </Field>

                    <Field label="Default Timezone">
                      <SelectInput
                        value={settings.defaultTimezone}
                        onChange={(v) => updateSetting("defaultTimezone", v)}
                        options={[
                          "Asia/Kolkata",
                          "UTC",
                          "Europe/London",
                          "America/New_York",
                        ]}
                      />
                    </Field>
                  </section>
                </div>
              ) : null}

              {activeTab === "auction" ? (
                <div className="space-y-8">
                  <section>
                    <SectionHeading
                      title="Default Auction Preferences"
                      description="Suggested defaults when creating a new auction. Actual auction settings may override them."
                    />

                    <Field
                      label="Default Visibility"
                      description="Whether new auctions start as public or private."
                    >
                      <SelectInput
                        value={settings.defaultVisibility}
                        onChange={(v) => updateSetting("defaultVisibility", v)}
                        options={["PUBLIC", "PRIVATE"]}
                      />
                    </Field>

                    <Field
                      label="Default Participation"
                      description="Open registration or restricted/invitation-based participation."
                    >
                      <SelectInput
                        value={settings.defaultParticipation}
                        onChange={(v) =>
                          updateSetting("defaultParticipation", v)
                        }
                        options={["OPEN", "RESTRICTED"]}
                      />
                    </Field>

                    <Field
                      label="Default Currency"
                      description="Currency preselected for new auctions."
                    >
                      <SelectInput
                        value={settings.defaultCurrency}
                        onChange={(v) => updateSetting("defaultCurrency", v)}
                        options={["INR", "USD", "EUR", "GBP"]}
                      />
                    </Field>
                  </section>

                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                    <p className="text-sm font-semibold text-amber-900">
                      Important
                    </p>
                    <p className="mt-1 text-sm leading-6 text-amber-800">
                      These are UI preview values. They will not automatically
                      change the defaults used by Create Auction until a
                      persistent settings service is connected.
                    </p>
                  </div>
                </div>
              ) : null}

              {activeTab === "bidding" ? (
                <div className="space-y-8">
                  <section>
                    <SectionHeading
                      title="Bid Configuration"
                      description="Preview proposed default bid values. Confirm your auction policies before using these as authoritative rules."
                    />

                    <Field
                      label="Forward Auction Bid Step"
                      description="Suggested minimum increment for forward bidding."
                    >
                      <TextInput
                        value={settings.forwardBidStep}
                        onChange={(v) => updateSetting("forwardBidStep", v)}
                        type="number"
                      />
                    </Field>

                    <Field
                      label="Reverse Auction Bid Step"
                      description="Suggested decrement amount for reverse bidding."
                    >
                      <TextInput
                        value={settings.reverseBidStep}
                        onChange={(v) => updateSetting("reverseBidStep", v)}
                        type="number"
                      />
                    </Field>

                    <Field
                      label="Maximum Bid Movement Multiplier"
                      description="Proposed multiplier applied to the lot's bid step."
                    >
                      <TextInput
                        value={settings.maxBidMovement}
                        onChange={(v) => updateSetting("maxBidMovement", v)}
                        type="number"
                      />
                    </Field>

                    <Field
                      label="Default GST"
                      description="Suggested GST rate for new lots."
                    >
                      <SelectInput
                        value={settings.gstDefault}
                        onChange={(v) => updateSetting("gstDefault", v)}
                        options={["No GST", "5%", "12%", "18%", "28%"]}
                      />
                    </Field>
                  </section>

                  <section>
                    <SectionHeading
                      title="Auto Extension"
                      description="Suggested extension settings for auctions that enable auto-extension."
                    />

                    <Field
                      label="Extension Duration (minutes)"
                      description="Extra time added when the configured extension rule triggers."
                    >
                      <TextInput
                        value={settings.defaultExtension}
                        onChange={(v) => updateSetting("defaultExtension", v)}
                        type="number"
                      />
                    </Field>

                    <Field
                      label="Maximum Extensions"
                      description="Proposed maximum number of extensions."
                    >
                      <TextInput
                        value={settings.defaultExtensionLimit}
                        onChange={(v) =>
                          updateSetting("defaultExtensionLimit", v)
                        }
                        type="number"
                      />
                    </Field>
                  </section>

                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                    <p className="text-sm font-semibold text-amber-900">
                      Rule confirmation required
                    </p>
                    <p className="mt-1 text-sm leading-6 text-amber-800">
                      These controls are not yet connected to live bid
                      validation. Do not use them as proof that bidding rules
                      have been enforced by the server.
                    </p>
                  </div>
                </div>
              ) : null}

              {activeTab === "notifications" ? (
                <div>
                  <SectionHeading
                    title="Notification Preferences"
                    description="Choose which notification categories you want enabled in this settings preview."
                  />

                  <ToggleRow
                    title="Email Notifications"
                    description="General email notification preference."
                    checked={settings.emailNotifications}
                    onChange={(v) => updateSetting("emailNotifications", v)}
                  />

                  <ToggleRow
                    title="Auction Reminders"
                    description="Reminders for upcoming auction start and end times."
                    checked={settings.auctionReminders}
                    onChange={(v) => updateSetting("auctionReminders", v)}
                  />

                  <ToggleRow
                    title="Approval Notifications"
                    description="Alerts related to pending approvals."
                    checked={settings.approvalNotifications}
                    onChange={(v) => updateSetting("approvalNotifications", v)}
                  />

                  <ToggleRow
                    title="Result Notifications"
                    description="Alerts when auction results are available."
                    checked={settings.resultNotifications}
                    onChange={(v) => updateSetting("resultNotifications", v)}
                  />

                  <ToggleRow
                    title="Payment Notifications"
                    description="Alerts for payment and EMD-related events."
                    checked={settings.paymentNotifications}
                    onChange={(v) => updateSetting("paymentNotifications", v)}
                  />

                  <ToggleRow
                    title="Security Alerts"
                    description="Alerts for security-related account events."
                    checked={settings.securityAlerts}
                    onChange={(v) => updateSetting("securityAlerts", v)}
                  />

                  <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
                    Changing these switches currently affects only this
                    page&apos;s preview state. Email delivery and notification
                    dispatch are not changed by these controls.
                  </div>
                </div>
              ) : null}

              {activeTab === "security" ? (
                <div className="space-y-8">
                  <section>
                    <SectionHeading
                      title="Account Security"
                      description="Review the security preferences planned for the platform."
                    />

                    <ToggleRow
                      title="Strong Password Policy"
                      description="Proposed requirement for stronger user passwords."
                      checked={settings.requireStrongPassword}
                      onChange={(v) => updateSetting("requireStrongPassword", v)}
                    />

                    <ToggleRow
                      title="Login Activity Alerts"
                      description="Proposed notifications for account login activity."
                      checked={settings.notifyLoginActivity}
                      onChange={(v) => updateSetting("notifyLoginActivity", v)}
                    />
                  </section>

                  <section>
                    <SectionHeading
                      title="Platform Availability"
                      description="Maintenance mode is shown here as a preview control only."
                    />

                    <ToggleRow
                      title="Maintenance Mode"
                      description="Would restrict normal platform access when implemented with server-side controls."
                      checked={settings.maintenanceMode}
                      onChange={(v) => updateSetting("maintenanceMode", v)}
                    />
                  </section>

                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
                    <p className="text-sm font-semibold text-rose-900">
                      Security notice
                    </p>
                    <p className="mt-1 text-sm leading-6 text-rose-800">
                      These switches do not enforce authentication, password
                      policies or maintenance restrictions. Those protections
                      must be implemented and verified on the server.
                    </p>
                  </div>
                </div>
              ) : null}

              {activeTab === "appearance" ? (
                <div>
                  <SectionHeading
                    title="Interface Preferences"
                    description="Choose the color theme for this browser."
                  />
                  <Field label="Color theme" description="Applies to the public site and all portals on this browser.">
                    <ThemeSwitch />
                  </Field>

                  <ToggleRow
                    title="Compact Layout"
                    description="A future option for reducing spacing in tables and panels."
                    checked={settings.compactLayout}
                    onChange={(v) => updateSetting("compactLayout", v)}
                  />

                  <ToggleRow
                    title="Show Help Text"
                    description="Display explanatory hints beside settings."
                    checked={settings.showHelpText}
                    onChange={(v) => updateSetting("showHelpText", v)}
                  />

                  <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-600">
                    The color theme is saved immediately. Compact Layout and Show Help Text are previews.
                  </div>
                </div>
              ) : null}

              {/* Footer actions */}
              <div className="mt-8 flex flex-col gap-3 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs leading-5 text-slate-500">
                  Platform preferences are available as previews.
                </p>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNotice(false);
                      setActiveTab("general");
                    }}
                    className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>

                  <button
                    type="button"
                    onClick={showPreviewNotice}
                    className="inline-flex min-h-11 items-center justify-center rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800"
                  >
                    Preview Changes
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Bottom help panel */}
        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-bold text-slate-900">
                Need help with configuration?
              </h2>
              <p className="mt-1 text-sm leading-6 text-slate-500">
                Review the current admin modules or return to the dashboard.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                href="/admin/auctions"
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                View Auctions
              </Link>

              <Link
                href="/admin"
                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700"
              >
                Dashboard
              </Link>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
