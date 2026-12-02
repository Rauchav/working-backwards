import { cn } from "@/lib/utils";

/** Text-only platform logo. An idea may pass its own logo URL to replace it. */
export function Logo({ className, logoUrl, name }: { className?: string; logoUrl?: string | null; name?: string }) {
  if (logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logoUrl} alt={name ?? "Logo"} className={cn("h-8 w-auto", className)} />;
  }
  return (
    <span className={cn("text-xl font-black tracking-tight leading-none", className)}>
      <span className="text-navy">Working</span> <span className="text-gold">Backwards</span>
    </span>
  );
}
