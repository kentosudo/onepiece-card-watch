import { cn } from "@/lib/utils";

/** カード画像（なければ灰色の枠）。外部URLの画像なので next/image ではなく img を使う */
export function CardThumb({ src, alt, className }: { src: string | null; alt: string; className?: string }) {
  if (!src) {
    return (
      <div
        aria-hidden
        className={cn("flex shrink-0 items-center justify-center rounded-md bg-muted text-[10px] text-muted-foreground", className)}
      >
        画像なし
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} loading="lazy" className={cn("shrink-0 rounded-md bg-muted object-cover", className)} />
  );
}
