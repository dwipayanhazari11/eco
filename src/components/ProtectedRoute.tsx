import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { EcoLogo } from './EcoLogo';
import { Skeleton, SkeletonHandoff, SkeletonLine } from './motion';

function AuthShellSkeleton() {
  return (
    <div
      aria-label="Verifying your ECO session"
      className="eco-canvas-bg relative flex min-h-dvh flex-col overflow-hidden text-[#0B0E26] dark:text-[#FFFFFF]"
    >
      <div aria-hidden="true" className="eco-aurora-layer" />
      <div aria-hidden="true" className="eco-starlight" />

      {/* Header Skeleton matching app top bar */}
      <header className="relative z-10 border-b border-[rgba(79,70,229,0.14)] bg-white/32 backdrop-blur-md dark:border-[rgba(180,190,255,0.12)] dark:bg-[rgba(10,12,26,0.68)]">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-3.5 sm:px-8">
          <EcoLogo size="md" />
          <div className="flex items-center gap-3">
            <Skeleton rounded="full" className="hidden h-8 w-28 sm:block" />
            <Skeleton rounded="full" className="h-9 w-24" />
            <Skeleton rounded="full" className="h-9 w-9" />
          </div>
        </div>
      </header>

      {/* Centered Frosted Content Frame Skeleton */}
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-6 py-12 sm:px-8">
        <div className="eco-glass w-full max-w-lg space-y-5 rounded-[28px] p-8">
          <div className="flex items-center justify-between gap-3">
            <SkeletonLine widthClass="w-40" heightClass="h-5" />
            <Skeleton rounded="full" className="h-6 w-16" />
          </div>
          <div className="space-y-2.5">
            <SkeletonLine widthClass="w-full" heightClass="h-3" />
            <SkeletonLine widthClass="w-5/6" heightClass="h-3" />
            <SkeletonLine widthClass="w-2/3" heightClass="h-3" />
          </div>
          <div className="flex items-center gap-3 pt-2">
            <Skeleton rounded="full" className="h-11 w-36" />
            <Skeleton rounded="full" className="h-11 flex-1" />
          </div>
        </div>
      </main>
    </div>
  );
}

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (!loading && !user) {
    const intendedPath = `${location.pathname}${location.search}${location.hash}`;
    const loginUrl = `/?redirect=${encodeURIComponent(intendedPath)}`;
    return <Navigate to={loginUrl} state={{ from: intendedPath }} replace />;
  }

  return (
    <SkeletonHandoff loading={loading} skeleton={<AuthShellSkeleton />}>
      {children}
    </SkeletonHandoff>
  );
}
