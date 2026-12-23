"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Brand } from "@/components/Brand";
import { LanguageSelector } from "@/components/LanguageSelector";
import { OtpStep } from "@/components/OtpStep";
import { PhoneStep } from "@/components/PhoneStep";
import { PublicStatsBlock } from "@/components/PublicStats";
import { useAuth, useI18n } from "@/components/Providers";

type Step = "phone" | "otp";

export default function AuthPage() {
  const { t } = useI18n();
  const { token, ready, signIn } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [leaving, setLeaving] = useState(false);
  const swapTimer = useRef<number | null>(null);

  useEffect(() => {
    if (ready && token) router.replace("/app");
  }, [ready, token, router]);

  useEffect(
    () => () => {
      if (swapTimer.current) window.clearTimeout(swapTimer.current);
    },
    [],
  );

  function handlePhoneSent(nextPhone: string) {
    setPhone(nextPhone);
    setLeaving(true);
    swapTimer.current = window.setTimeout(() => {
      setStep("otp");
      setLeaving(false);
    }, 170);
  }

  function handleVerified(nextToken: string) {
    signIn(nextToken, phone);
    router.replace("/app");
  }

  function handleBackToPhone() {
    setStep("phone");
    setLeaving(false);
  }

  return (
    <div className="auth-layout">
      <aside className="auth-aside on-dark">
        <div className="auth-aside-top">
          <Brand sub={t("brand.tagline")} />
          <LanguageSelector dark />
        </div>

        <div className="auth-aside-copy">
          <div className="aside-rule" aria-hidden="true" />
          <h2>{t("auth.asideHeading")}</h2>
          <p>{t("auth.asideText")}</p>
        </div>

        <PublicStatsBlock />
      </aside>

      <main id="main" className="auth-main">
        <div className="auth-mobile-head">
          <Brand sub={t("brand.tagline")} />
          <LanguageSelector />
        </div>

        <div className="auth-core">
          <div className="step-swap">
            <div
              key={step}
              className={leaving ? "step-leave" : "step-enter"}
              aria-live="polite"
            >
              {step === "phone" ? (
                <PhoneStep onSent={handlePhoneSent} />
              ) : (
                <OtpStep
                  phone={phone}
                  onBack={handleBackToPhone}
                  onVerified={handleVerified}
                />
              )}
            </div>
          </div>
        </div>

        <div className="auth-mobile-stats">
          <PublicStatsBlock light />
        </div>
      </main>
    </div>
  );
}
