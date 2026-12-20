"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { createBrowserApi, type ProfileResponse } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Combobox, resolveOption } from "@/components/ui/combobox";
import { Disclosure } from "@/components/ui/disclosure";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Field, FieldError } from "@/components/ui/field";
import { useFocusFirstInvalid } from "@/components/auth/form-parts";
import { useHydrated } from "@/lib/hooks/use-hydrated";
import { FormMessage } from "@/components/ui/form-message";
import { countryByCode, countryOptions, type ComboOption } from "@/lib/profile/countries";
import { localeOptionsWith } from "@/lib/profile/locales";
import { buildPhone, phoneDefaults } from "@/lib/profile/phone";
import { NETWORK_MESSAGE, parseProblem } from "@/lib/profile/problem";

const DISPLAY_NAME_MAX = 80;

const phoneCountries = countryOptions("en", true);
const phoneCountryText = (o: ComboOption) => `${o.label} (${o.hint})`;

interface Saved {
  displayName: string;
  profile: ProfileResponse;
}

type Errors = Partial<Record<"display_name" | "phone" | "locale", string>>;

/** The API's field names mapped to the form's field ids. */
const FIELD_OF_API: Record<string, keyof Errors> = {
  display_name: "display_name",
  phone_e164: "phone",
  locale: "locale",
};

const text = (fd: FormData, name: string) => String(fd.get(name) ?? "");

/**
 * Profile form: display name, read-only email, phone and locale.
 *
 * Every input is uncontrolled and read from FormData on submit, so text typed before hydration is
 * kept and nothing is ever put in the URL (the form posts, and the button is disabled until
 * hydrated). Values are never logged.
 */
export function ProfileForm({ email, displayName, profile, children }: { email: string; displayName: string | null; profile: ProfileResponse; children?: React.ReactNode }) {
  const router = useRouter();
  const form = React.useRef<HTMLFormElement>(null);
  const hydrated = useHydrated();
  const [saved, setSaved] = React.useState<Saved>({ displayName: displayName ?? "", profile });
  const [version, setVersion] = React.useState(0);
  const [errors, setErrors] = React.useState<Errors>({});
  const [message, setMessage] = React.useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  useFocusFirstInvalid(form, attempt);

  // Same on the server and in the browser: the stored number's country, else the locale's region.
  const phone = phoneDefaults(saved.profile.phone_e164, saved.profile.locale);
  const phoneCountry = phone.country ? countryByCode(phone.country) : undefined;
  const phoneCountryDefault = phoneCountry ? `${phoneCountryOption(phoneCountry.code)} (+${phoneCountry.dial})` : "";
  function fail(errs: Errors, formMessage?: string) {
    setErrors(errs);
    setMessage(formMessage ? { kind: "error", text: formMessage } : null);
    setAttempt((n) => n + 1);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fd = new FormData(e.currentTarget);
    const name = text(fd, "display_name").trim();
    const phoneInput = text(fd, "phone");
    const country = resolveOption(phoneCountries, text(fd, "phone_country"), phoneCountryText)?.value;
    const locale = text(fd, "locale");

    const errs: Errors = {};
    // Count characters (code points), as the API does.
    if ([...name].length > DISPLAY_NAME_MAX) errs.display_name = `Use at most ${DISPLAY_NAME_MAX} characters.`;
    if (phoneInput.trim() !== "" && !phoneInput.trim().startsWith("+") && !country) {
      errs.phone = "Choose the country this number belongs to.";
    }
    if (Object.keys(errs).length > 0) return fail(errs);

    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      const api = await createBrowserApi();
      const { data, error, response } = await api.PATCH("/api/v1/me/profile", {
        body: {
          display_name: name === "" ? null : name,
          phone_e164: buildPhone(country ?? "", phoneInput),
          locale,
        },
      });
      if (!response.ok || !data) {
        const problem = parseProblem(response.status, error);
        const next: Errors = {};
        const unmapped: string[] = [];
        for (const [field, msg] of Object.entries(problem.fields)) {
          const target = FIELD_OF_API[field];
          if (target) next[target] = msg;
          else unmapped.push(msg);
        }
        fail(next, problem.form ?? (unmapped.length ? unmapped.join(" ") : undefined));
      } else {
        // Re-render the inputs from what the API stored (for example the phone in its normalised form).
        setSaved({ displayName: data.display_name ?? "", profile: data });
        setVersion((v) => v + 1);
        setMessage({ kind: "success", text: "Profile saved." });
        router.refresh(); // the (app) layout re-reads the profile
      }
    } catch {
      fail({}, NETWORK_MESSAGE);
    }
    setBusy(false);
  }

  // The phone sits in a disclosure that is closed when there is no number and open when there is one (minimal-ui.md 10.5).
  // Its fields stay in the page while it is closed, so they are still part of the form.
  return (
    <div>
      <h2 id="profile-heading" className="sr-only">
        Your details
      </h2>
      {/* method="post": if the form is ever submitted without JavaScript, nothing goes into the URL. */}
      <form
        id="profile-form"
        ref={form}
        method="post"
        noValidate
        onSubmit={onSubmit}
        onInput={() => message?.kind === "success" && setMessage(null)}
        aria-labelledby="profile-heading"
        aria-busy={busy || undefined}
        className="space-y-6"
        data-testid="profile-form"
      >
        <FormMessage kind={message?.kind ?? "info"} id="profile-form-message">
          {message?.text}
        </FormMessage>

        <div key={version} className="space-y-6">
          <Field
            id="display_name"
            label="Name"
            autoComplete="name"
            defaultValue={saved.displayName}
            hint="Shown to the people you share a household with."
            error={errors.display_name}
          />

          <div>
            <p className="text-body font-medium">Email</p>
            {/* Plain text, not a field: it is never part of a form post. */}
            <p className="mt-1 break-words text-body text-muted-foreground" data-testid="profile-email" aria-describedby="email-hint">
              {email}
            </p>
            <p id="email-hint" className="mt-1 text-small text-muted-foreground">
              From your Google account. It cannot be changed here.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="locale" className="text-body">
              Language
            </Label>
            <NativeSelect
              id="locale"
              name="locale"
              defaultValue={saved.profile.locale}
              aria-invalid={errors.locale ? true : undefined}
              aria-describedby={["locale-hint", errors.locale ? "locale-error" : null].filter(Boolean).join(" ")}
            >
              {localeOptionsWith(saved.profile.locale).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </NativeSelect>
            <p id="locale-hint" className="text-small text-muted-foreground">
              Numbers and dates are shown in the Swedish format for now.
            </p>
            <FieldError id="locale-error" error={errors.locale} />
          </div>

          <Disclosure id="phone-section" label="Phone number" defaultOpen={saved.profile.phone_e164 !== null && saved.profile.phone_e164 !== ""} keepMounted testId="phone-disclosure">
            <div className="space-y-2" role="group" aria-labelledby="phone-label">
              <Label id="phone-label" htmlFor="phone" className="text-body">
                Phone
              </Label>
              <div className="grid gap-2 md:grid-cols-[14rem_minmax(0,1fr)]">
                <Combobox
                  id="phone_country"
                  name="phone_country"
                  label="Phone country"
                  listLabel="Phone countries"
                  options={phoneCountries}
                  textFor={phoneCountryText}
                  defaultText={phoneCountryDefault}
                  placeholder="Country"
                />
                <Input
                  id="phone"
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  placeholder="6 1234 5678"
                  defaultValue={phone.number}
                  aria-invalid={errors.phone ? true : undefined}
                  aria-describedby={["phone-hint", errors.phone ? "phone-error" : null].filter(Boolean).join(" ")}
                />
              </div>
              <p id="phone-hint" className="text-small text-muted-foreground">
                Optional. Pick the country, then type the number. We save it in international format.
              </p>
              <FieldError id="phone-error" error={errors.phone} />
            </div>
          </Disclosure>
        </div>
      </form>

      {/* The addresses sit between the details and the one Save button, as in the wireframe. They are
          managed with their own dialogs, so they are not part of the form; the button belongs to it by id. */}
      {children}

      <Button
        type="submit"
        form="profile-form"
        className="mt-6 w-full sm:w-auto"
        disabled={!hydrated}
        aria-disabled={busy || undefined}
        aria-busy={busy || undefined}
        data-testid="save-profile"
      >
        {busy ? "Saving…" : "Save changes"}
      </Button>
    </div>
  );
}

function phoneCountryOption(code: string): string {
  return phoneCountries.find((o) => o.value === code)?.label ?? code;
}
