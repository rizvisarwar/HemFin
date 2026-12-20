import { Suspense } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { AppShellClient } from "@/components/layout/app-shell-client";
import { ApiUnavailable } from "@/components/layout/api-unavailable";
import type { SpaceSummary } from "@/components/layout/types";
import { Skeleton } from "@/components/ui/skeleton";
import { FormatProvider } from "@/components/format-provider";
import { userName, type ShellUser } from "@/lib/account";
import { fetchMe } from "@/lib/api-server";
import { parseSidebarPref, SIDEBAR_COOKIE } from "@/lib/sidebar";
import { resolveSpaceId, SPACE_COOKIE } from "@/lib/space";

async function ShellWithSpace({ children }: { children: React.ReactNode }) {
  // Request-time work (session, API call, timeouts) must come after a dynamic API (see HEM-007).
  await connection();
  // The user's real spaces come from the API (the first call also provisions a new user).
  const me = await fetchMe();
  if (!me || me.spaces.length === 0) return <ApiUnavailable />;
  const spaces: SpaceSummary[] = me.spaces.map((s) => ({ id: s.id, name: s.name, type: s.type, role: s.role }));
  // The active space is read from the cookie so the server renders it first time.
  const jar = await cookies();
  const saved = jar.get(SPACE_COOKIE)?.value;
  const initialSpaceId = resolveSpaceId(saved, spaces);
  // A saved space the user can no longer open: the shell shows the personal space and says so.
  const staleSpaceId = saved && !spaces.some((s) => s.id === saved) ? saved : undefined;
  const user: ShellUser = { name: userName(me.display_name, me.email), email: me.email };
  const sidebarPref = parseSidebarPref(jar.get(SIDEBAR_COOKIE)?.value);
  return (
    <FormatProvider>
      <AppShellClient
        userId={me.id}
        spaces={spaces}
        initialSpaceId={initialSpaceId}
        staleSpaceId={staleSpaceId}
        user={user}
        sidebarPref={sidebarPref}
      >
        {children}
      </AppShellClient>
    </FormatProvider>
  );
}

function ShellFallback() {
  return (
    <div className="min-h-dvh md:flex" aria-busy="true">
      <div className="h-14 border-b-2 border-border md:hidden" />
      <div className="hidden w-16 shrink-0 border-r border-border md:block xl:w-60" />
      <div className="flex-1 space-y-4 px-5 pt-8 md:px-8 md:pt-12 xl:px-10">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 w-full max-w-[672px]" />
      </div>
    </div>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <ShellWithSpace>{children}</ShellWithSpace>
    </Suspense>
  );
}
