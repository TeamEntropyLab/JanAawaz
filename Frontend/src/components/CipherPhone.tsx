"use client";

import { useEffect, useMemo, useRef, useState } from "react";

const SCRAMBLE_CHARS = "0123456789#$%&@*+=?<>/";
const TICK_MS = 48;
const TOTAL_TICKS = 24;
const STAGGER = 2;

/**
 * Privacy mask: shows the first 2 digits, then `#` characters.
 * The scramble is only visual. The real phone number stays in page state
 * and is never modified by this component.
 */
function nationalDigits(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  // Accept +977XXXXXXXXXX or XXXXXXXXXX. The animation never alters the real value.
  return digits.startsWith("977") && digits.length > 10 ? digits.slice(3) : digits;
}

export function maskTarget(phone: string): string {
  const digits = nationalDigits(phone);
  // "98" + 10 hash characters, as requested for the OTP screen.
  const prefix = digits.slice(0, 2).padEnd(2, "9");
  return `${prefix}##########`;
}

function randomChars(length: number): string {
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += SCRAMBLE_CHARS[Math.floor(Math.random() * SCRAMBLE_CHARS.length)];
  }
  return out;
}

export function CipherPhone({ phone }: { phone: string }) {
  const target = useMemo(() => maskTarget(phone), [phone]);
  const [display, setDisplay] = useState(target);
  const [scrambling, setScrambling] = useState(false);
  const tickRef = useRef(0);

  useEffect(() => {
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduce || target.length === 0) {
      setDisplay(target);
      setScrambling(false);
      return;
    }

    tickRef.current = 0;
    setScrambling(true);
    setDisplay(randomChars(target.length));

    const timer = window.setInterval(() => {
      tickRef.current += 1;
      const tick = tickRef.current;
      let settled = true;
      let next = "";
      for (let i = 0; i < target.length; i += 1) {
        const settleAt = TOTAL_TICKS - (target.length - i) * STAGGER;
        if (tick >= settleAt) {
          next += target[i];
        } else {
          settled = false;
          next += SCRAMBLE_CHARS[Math.floor(Math.random() * SCRAMBLE_CHARS.length)];
        }
      }
      setDisplay(next);
      if (settled || tick > TOTAL_TICKS + 8) {
        window.clearInterval(timer);
        setDisplay(target);
        setScrambling(false);
      }
    }, TICK_MS);

    return () => window.clearInterval(timer);
  }, [target]);

  return (
    <span
      className="cipher-value"
      data-scrambling={scrambling}
      aria-hidden="true"
      style={{ fontVariantNumeric: "tabular-nums" }}
    >
      {display}
    </span>
  );
}
