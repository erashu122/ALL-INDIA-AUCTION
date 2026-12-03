import { cn } from "@/lib/utils";

type BadgeVariant = "neutral" | "primary" | "success" | "warning" | "danger";

type BadgeProps = React.HTMLAttributes<HTMLSpanElement> & {
  variant?: BadgeVariant;
};

const variants: Record<BadgeVariant, string> = {
  neutral: "bg-[var(--color-surface-muted)] text-[var(--color-text-muted)]",
  primary: "bg-[var(--tint-brand)] text-[var(--color-brand-text)]",
  success: "bg-[var(--tint-success)] text-[var(--color-success)]",
  warning: "bg-[var(--tint-warning)] text-[var(--color-warning)]",
  danger: "bg-[var(--tint-danger)] text-[var(--color-danger)]",
};

export function Badge({ className, variant = "neutral", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-1 text-xs font-medium",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}

export function StatusBadge(props: BadgeProps) {
  return <Badge {...props} />;
}
