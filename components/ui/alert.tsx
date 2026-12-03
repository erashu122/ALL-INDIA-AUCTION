import { cn } from "@/lib/utils";

type AlertVariant = "info" | "success" | "warning" | "danger";

type AlertProps = React.HTMLAttributes<HTMLDivElement> & {
  variant?: AlertVariant;
};

const variants: Record<AlertVariant, string> = {
  info: "border-[var(--color-border)] bg-[var(--tint-info)] text-[var(--color-info)]",
  success: "border-[var(--color-border)] bg-[var(--tint-success)] text-[var(--color-success)]",
  warning: "border-[var(--color-border)] bg-[var(--tint-warning)] text-[var(--color-warning)]",
  danger: "border-[var(--color-border)] bg-[var(--tint-danger)] text-[var(--color-danger)]",
};

export function Alert({ className, variant = "info", ...props }: AlertProps) {
  return (
    <div
      className={cn("rounded-[var(--radius-md)] border p-4 text-sm", variants[variant], className)}
      role="status"
      {...props}
    />
  );
}
