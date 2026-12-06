"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Screen, ScrollBody } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { Button } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/icon";
import type { StoreSetup } from "@/lib/store-setup";
import { AddStaffForm } from "@/app/(dashboard)/admin/staff/new/add-staff-form";

type Step = 1 | 2 | 3;

const TITLES: Record<Step, string> = { 1: "Welcome", 2: "Invite your staff", 3: "Add your products" };

/** Welcome → Invite staff → Add products. Every step can be skipped; back
 *  steps within the flow, and on the first step falls back to Home so the
 *  screen is never stranded (CLAUDE.md, "Every nested screen has a back
 *  button"). */
export function WelcomeFlow({ storeName, firstName, setup }: { storeName: string; firstName: string; setup: StoreSetup }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  const [invited, setInvited] = useState<string[]>([]);

  const done = () => router.push("/home");

  return (
    <Screen>
      <TopBar
        title={TITLES[step]}
        eyebrow={`Step ${step} of 3`}
        onBack={step > 1 ? () => setStep((step - 1) as Step) : undefined}
        backHref="/home"
        right={
          <Link
            href="/home"
            className="ds-nav-link rounded-sm px-2 py-1 font-ui text-small-strong text-text-muted transition-transform duration-fast ease-standard active:scale-95"
          >
            Skip
          </Link>
        }
      />

      {step === 1 ? (
        <ScrollBody>
          <Intro icon="sparkles" title={`Welcome to ${storeName}, ${firstName}`}>
            You&rsquo;re the Admin here. Two quick things get the team going: invite the people who&rsquo;ll work the
            Store, and add the products you sell. Skip either — they&rsquo;ll wait for you on Home.
          </Intro>
          <div className="grid gap-2 px-5 pt-6 pb-8">
            <Button full iconAfter="chevron-right" onClick={() => setStep(2)}>
              Get started
            </Button>
          </div>
        </ScrollBody>
      ) : null}

      {step === 2 ? (
        <AddStaffForm
          onSent={(email) => setInvited((prev) => [...prev, email])}
          header={
            <>
              <Intro icon="user-plus" title="Who works here?">
                Support Agents log orders and ship parcels; Suppliers buy what&rsquo;s been ordered. They&rsquo;ll get an
                email and set their own name and password.
              </Intro>
              {invited.length > 0 || setup.hasStaff ? (
                <ul className="mx-5 mt-4 overflow-hidden rounded-md border border-line-hairline bg-surface-card">
                  {setup.hasStaff && invited.length === 0 ? (
                    <Done>Your Store already has staff.</Done>
                  ) : (
                    invited.map((email, i) => <Done key={`${email}-${i}`}>{email}</Done>)
                  )}
                </ul>
              ) : null}
            </>
          }
          footer={
            <div className="px-5 pb-8">
              <Button full variant={invited.length > 0 ? "secondary" : "ghost"} iconAfter="chevron-right" onClick={() => setStep(3)}>
                {invited.length > 0 ? "Continue" : "Skip for now"}
              </Button>
            </div>
          }
        />
      ) : null}

      {step === 3 ? (
        <ScrollBody>
          <Intro icon="package" title="What do you sell?">
            {setup.hasProducts
              ? "Your catalog already has products — you can add more any time from Products on Home."
              : "Add a product once — name, price, photos, the colors and sizes it comes in — and every order can pick it from then on."}
          </Intro>
          <div className="grid gap-2 px-5 pt-6 pb-8">
            <Button full icon="plus" onClick={() => router.push("/products/new")}>
              Create a product
            </Button>
            <Button full variant="ghost" onClick={done}>
              {setup.hasProducts ? "Go to Home" : "I’ll do it later"}
            </Button>
          </div>
        </ScrollBody>
      ) : null}
    </Screen>
  );
}

function Intro({ icon, title, children }: { icon: IconName; title: string; children: React.ReactNode }) {
  return (
    <div className="px-5 pt-6">
      <span className="flex size-12 items-center justify-center rounded-full bg-surface-raised text-text-strong">
        <Icon name={icon} size={22} />
      </span>
      <h1 className="mt-4 font-display text-display-sm tracking-display text-text-strong">{title}</h1>
      <p className="mt-2 font-ui text-body text-text-muted">{children}</p>
    </div>
  );
}

function Done({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2.5 border-b border-line-hairline px-4 py-3 last:border-b-0">
      <Icon name="circle-check" size={18} color="var(--color-text-strong)" />
      <span className="min-w-0 flex-1 truncate font-ui text-small text-text-strong">{children}</span>
    </li>
  );
}
