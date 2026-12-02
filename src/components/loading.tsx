import { Loader2 } from 'lucide-react';

export function Loading() {
  return (
    <div className="flex h-screen w-full items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin text-primary" />
      加载中…
    </div>
  );
}
