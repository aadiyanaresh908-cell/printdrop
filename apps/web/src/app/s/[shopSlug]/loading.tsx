import { Skeleton } from "@/components/ui";

export default function CustomerShopLoading() {
  return (
    <main className="min-h-screen bg-ivory">
      <div className="h-[88px] w-full bg-petrol" />
      <div className="mx-auto flex w-full max-w-lg flex-col gap-5 px-4 py-6">
        <Skeleton className="h-3 w-full" />
        <div className="rounded-[16px] border border-border-warm bg-surface p-5 shadow-warm-sm">
          <Skeleton className="mb-4 h-6 w-48" />
          <Skeleton className="h-44 w-full rounded-[14px]" />
          <Skeleton className="mt-4 h-4 w-2/3" />
        </div>
        <Skeleton className="h-14 w-full rounded-[14px]" />
      </div>
    </main>
  );
}
