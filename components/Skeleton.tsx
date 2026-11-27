import React from "react";

interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  className?: string;
}

export function Skeleton({ className = "", ...props }: SkeletonProps) {
  return (
    <div
      className={`skeleton-shimmer bg-slate-200/80 dark:bg-white/10 border border-slate-200/60 dark:border-white/10 rounded-lg ${className}`}
      {...props}
    />
  );
}

export function ProductCardSkeleton({ className = "" }: { className?: string }) {
  return (
    <div
      className={`flex flex-col justify-between bg-white dark:bg-[#131624] rounded-2xl p-5 border border-slate-200 dark:border-white/10 shadow-sm min-h-[360px] animate-pulse-subtle ${className}`}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <Skeleton className="w-13 h-13 sm:w-14 sm:h-14 rounded-xl" />
          <div className="flex flex-col items-end gap-1.5">
            <Skeleton className="w-24 h-5 rounded-full" />
            <Skeleton className="w-14 h-3 rounded" />
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <Skeleton className="w-28 h-3 rounded" />
          <Skeleton className="w-4/5 h-5 rounded-md" />
          <div className="space-y-1.5 pt-1">
            <Skeleton className="w-full h-3 rounded" />
            <Skeleton className="w-3/4 h-3 rounded" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Skeleton className="w-24 h-5 rounded-full" />
          <Skeleton className="w-20 h-5 rounded-full" />
        </div>
      </div>

      <div className="pt-4 mt-4 border-t border-slate-100 space-y-3">
        <div className="flex items-baseline justify-between">
          <Skeleton className="w-24 h-6 rounded-md" />
          <Skeleton className="w-16 h-4 rounded-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="w-20 h-10 rounded-xl" />
          <Skeleton className="flex-1 h-10 rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function StorefrontSkeleton() {
  return (
    <div className="w-full min-h-screen bg-[#f8fafc] dark:bg-[#090910] text-slate-900 dark:text-slate-100 overflow-hidden px-4 sm:px-6 lg:px-8 py-12">
      <div className="max-w-7xl mx-auto space-y-10">
        <div className="flex flex-col items-center text-center space-y-4 py-8">
          <Skeleton className="w-56 h-7 rounded-full" />
          <Skeleton className="w-3/4 max-w-2xl h-12 rounded-2xl" />
          <Skeleton className="w-2/3 max-w-xl h-5 rounded-lg" />
          <div className="flex gap-3 pt-2">
            <Skeleton className="w-40 h-12 rounded-full" />
            <Skeleton className="w-36 h-12 rounded-full" />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((idx) => (
            <ProductCardSkeleton key={idx} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function ProductDetailSkeleton() {
  return (
    <div className="w-full min-h-screen bg-[#f8fafc] dark:bg-[#090910] px-4 sm:px-6 lg:px-8 py-10">
      <div className="max-w-7xl mx-auto space-y-6">
        <Skeleton className="w-40 h-6 rounded-lg" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 rounded-3xl p-8 flex flex-col items-center justify-center space-y-4 min-h-[360px]">
              <Skeleton className="w-28 h-28 rounded-2xl" />
              <Skeleton className="w-40 h-5 rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Skeleton className="h-16 rounded-2xl" />
              <Skeleton className="h-16 rounded-2xl" />
            </div>
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="space-y-3">
              <Skeleton className="w-32 h-5 rounded-full" />
              <Skeleton className="w-3/4 h-9 rounded-xl" />
              <Skeleton className="w-full h-4 rounded" />
              <Skeleton className="w-5/6 h-4 rounded" />
            </div>
            <Skeleton className="w-full h-24 rounded-2xl" />
            <div className="grid grid-cols-2 gap-3">
              <Skeleton className="h-12 rounded-2xl" />
              <Skeleton className="h-12 rounded-2xl" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProductsCatalogSkeleton() {
  return (
    <div className="w-full min-h-screen bg-[#f8fafc] dark:bg-[#090910] px-4 sm:px-6 lg:px-8 py-10">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="space-y-2 text-center max-w-2xl mx-auto">
          <Skeleton className="w-44 h-6 rounded-full mx-auto" />
          <Skeleton className="w-72 h-10 rounded-xl mx-auto" />
          <Skeleton className="w-96 max-w-full h-4 rounded mx-auto" />
        </div>
        <div className="bg-white dark:bg-[#131624] border border-slate-200 dark:border-white/10 rounded-2xl p-4 space-y-4">
          <Skeleton className="w-full h-12 rounded-xl" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 pt-2">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((idx) => (
            <ProductCardSkeleton key={idx} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function AdminDashboardSkeleton() {
  return (
    <div className="w-full min-h-screen bg-[#f8fafc] dark:bg-[#090910] text-slate-900 dark:text-slate-100 p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-white/10">
        <Skeleton className="w-48 h-8 rounded-lg" />
        <Skeleton className="w-28 h-9 rounded-lg" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-24 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="w-full h-72 rounded-2xl" />
    </div>
  );
}
