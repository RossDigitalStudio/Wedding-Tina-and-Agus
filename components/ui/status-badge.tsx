import { cn } from "@/lib/utils";

export function StatusBadge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "moss" | "burgundy" | "warning" | "success" | "danger" }) {
  const tones = {
    neutral: "bg-[var(--cream-2)] text-[var(--moss-dark)]",
    moss: "bg-[var(--moss-soft)] text-[var(--moss-dark)]",
    burgundy: "bg-[var(--burgundy-soft)] text-[var(--burgundy)]",
    warning: "bg-[var(--gold)] text-[var(--forest)]",
    success: "bg-[var(--moss-soft)] text-[var(--moss-dark)]",
    danger: "bg-[var(--burgundy-soft)] text-[var(--burgundy)]",
  };
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold", tones[tone])}>{children}</span>;
}
