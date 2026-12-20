import { Logo } from "@/components/layout/logo";
import { LandingSignIn } from "@/components/auth/landing-sign-in";

/**
 * The signed-out front door (docs/design/minimal-ui.md 3.1 and 11.2, amended 2026-12-20): the wordmark,
 * one sentence and one "Continue with Google" button. Signed-in visitors never see it: the proxy sends
 * them to Overview. HEM-034 adds the upload prompt after sign-in.
 */
export default function LandingPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <header className="flex h-14 items-center px-5 md:h-16 md:px-8 xl:px-10">
        <Logo />
      </header>
      <main id="main" className="flex flex-1 items-center justify-center px-5 pb-16">
        <div className="w-full max-w-sm text-center">
          <h1 className="text-page-title text-balance">See where your money goes.</h1>
          <div className="mt-8">
            <LandingSignIn />
          </div>
        </div>
      </main>
    </div>
  );
}
