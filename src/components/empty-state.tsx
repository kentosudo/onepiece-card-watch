import type { ReactNode } from "react";

// データがないときに「次に何をすればいいか」を案内する表示
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-12 text-center">
      <div className="text-muted-foreground [&_svg]:size-10">{icon}</div>
      <h2 className="text-lg font-bold">{title}</h2>
      <p className="max-w-xs text-sm text-muted-foreground">{description}</p>
      {action}
    </div>
  );
}
