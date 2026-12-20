import Link from "next/link";
import { Logo } from "@/components/layout/logo";
import { buttonVariants } from "@/components/ui/button";

/** The app's 404 page: unknown URLs, and routes whose feature flag is off (the proxy rewrites those here). */
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center px-5 md:h-16 md:px-8 xl:px-10">
        <Logo />
      </header>
      <main id="main" className="flex flex-1 items-center justify-center px-5 pb-16">
        <div className="w-full max-w-sm text-center">
          <h1 className="text-page-title text-balance">Page not found</h1>
          <p className="mt-4 text-lead text-muted-foreground">This page does not exist.</p>
          <div className="mt-8">
            <Link href="/dashboard" className={buttonVariants()}>
              Go to Overview
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
