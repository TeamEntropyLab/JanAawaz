"use client";

import { useState, type RefObject } from "react";

interface OtpInputProps {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  state?: "idle" | "error" | "success";
  inputRef: RefObject<HTMLInputElement | null>;
  labelledBy?: string;
}

/**
 * One real text input (autocomplete="one-time-code") with 6 visual slots.
 * The slots are decoration only; the input keeps leading zeros and supports paste.
 */
export function OtpInput({
  value,
  onChange,
  disabled = false,
  state = "idle",
  inputRef,
  labelledBy,
}: OtpInputProps) {
  const [focused, setFocused] = useState(false);
  const digits = value.split("");
  const activeIndex = value.length < 6 ? value.length : -1;

  return (
    <div
      className="otp-field"
      data-focus={focused}
      data-error={state === "error"}
      data-success={state === "success"}
    >
      <label className="sr-only" htmlFor="otp-code-input">
        {labelledBy}
      </label>
      <input
        ref={inputRef}
        id="otp-code-input"
        className="otp-input-real"
        name="otp"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={6}
        value={value}
        disabled={disabled}
        aria-invalid={state === "error"}
        onChange={(event) => {
          const next = event.target.value.replace(/\D/g, "").slice(0, 6);
          onChange(next);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      <div className="otp-slots" aria-hidden="true">
        {Array.from({ length: 6 }).map((_, index) => {
          const digit = digits[index];
          return (
            <div
              key={index}
              className="otp-slot"
              data-active={focused && activeIndex === index ? "true" : "false"}
            >
              {digit ? (
                <span key={`${index}-${digit}`} className="otp-digit" data-rolling="true">
                  {digit}
                </span>
              ) : (
                <span className="otp-slot-placeholder" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
