import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[#F6F7FB] text-[#1C1B33] dark:bg-[#0B0C18] dark:text-[#F1F0FB]">
        <div className="eco-glass flex flex-col items-center gap-3 rounded-3xl px-8 py-7">
          <Loader2 className="h-7 w-7 animate-spin text-[#6D5EF5] dark:text-[#9B91FF]" aria-hidden="true" />
          <p className="text-sm font-medium text-[#5C5E78] dark:text-[#A7AAC8]">
            Verifying your ECO session…
          </p>
        </div>
      </main>
    );
  }

  if (!user) {
    const intendedPath = `${location.pathname}${location.search}${location.hash}`;
    const loginUrl = `/?redirect=${encodeURIComponent(intendedPath)}`;
    return <Navigate to={loginUrl} state={{ from: intendedPath }} replace />;
  }

  return <>{children}</>;
}
