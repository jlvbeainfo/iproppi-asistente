"use client";

import { useState } from "react";

interface NumericInputProps {
  value: number | null;
  onValueChange: (val: number | null) => void;
  allowDecimal?: boolean;
  showEmptyWhenZero?: boolean;
  defaultOnBlur?: number | null;
  min?: number;
  max?: number;
  placeholder?: string;
  className?: string;
  id?: string;
}

function formatDisplay(
  value: number | null,
  showEmptyWhenZero: boolean
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "";
  if (showEmptyWhenZero && value === 0) return "";
  return String(value);
}

export default function NumericInput({
  value,
  onValueChange,
  allowDecimal = false,
  showEmptyWhenZero = true,
  defaultOnBlur,
  min,
  max,
  placeholder,
  className,
  id,
}: NumericInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState("");

  const displayValue = focused ? draft : formatDisplay(value, showEmptyWhenZero);

  function handleFocus() {
    setDraft(formatDisplay(value, showEmptyWhenZero));
    setFocused(true);
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value;

    if (allowDecimal) {
      // Permitir dígitos y un único separador decimal (. o ,)
      let cleaned = raw.replace(/[^0-9.,]/g, "").replace(/,/g, ".");
      const parts = cleaned.split(".");
      if (parts.length > 2) {
        cleaned = `${parts[0]}.${parts.slice(1).join("")}`;
      }
      setDraft(cleaned);

      if (cleaned === "" || cleaned === ".") {
        onValueChange(null);
        return;
      }
      const parsed = Number(cleaned);
      if (Number.isFinite(parsed)) {
        onValueChange(parsed);
      }
      return;
    }

    // Enteros: aceptar solo dígitos (si pegan "$2.500.000", queda "2500000")
    const digitsOnly = raw.replace(/\D/g, "");
    setDraft(digitsOnly);

    if (digitsOnly === "") {
      onValueChange(null);
      return;
    }
    const parsed = Number(digitsOnly);
    if (Number.isFinite(parsed)) {
      onValueChange(parsed);
    }
  }

  function handleBlur() {
    setFocused(false);
    const trimmed = draft.trim();
    if (trimmed === "" || trimmed === ".") {
      if (defaultOnBlur !== undefined) {
        onValueChange(defaultOnBlur);
      }
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      if (defaultOnBlur !== undefined) {
        onValueChange(defaultOnBlur);
      }
      return;
    }

    let clamped = parsed;
    if (min !== undefined && clamped < min) clamped = min;
    if (max !== undefined && clamped > max) clamped = max;
    if (clamped !== value) {
      onValueChange(clamped);
    }
  }

  return (
    <input
      id={id}
      type="text"
      inputMode={allowDecimal ? "decimal" : "numeric"}
      autoComplete="off"
      value={displayValue}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
      placeholder={placeholder}
      className={className}
    />
  );
}
