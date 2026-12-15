import { z } from "zod";
import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { ApiError } from "@/lib/api";

/**
 * The same rules and words as the web app's forms (`kheengz-nextjs/lib/validation.ts`, `lib/phone.ts`), so a person
 * reads one message whichever screen they use.
 */

/** Digits only: "+256 772-123 456" to "256772123456". */
export const digitsOf = (value: string) => (value ?? "").replace(/\D/g, "");

/** A Ugandan mobile as people type it (0772 123 456, 772123456) to digits with the country code; anything else as typed. */
export function toPhoneDigits(value: string | null | undefined): string {
  const digits = digitsOf(value ?? "");
  return /^0?7\d{8}$/.test(digits) ? `256${digits.replace(/^0/, "")}` : digits;
}

/** 10 to 15 digits with the country code, no leading zero. */
export const isValidPhone = (value: string) => /^[1-9]\d{9,14}$/.test(digitsOf(value));

export const requiredText = (message: string, min = 1) => z.string().trim().min(min, message);

export const email = () => z.string().trim().min(1, "Enter the email address.").email("Enter a valid email address.");

export const typedPhone = () =>
  z.string().trim().min(1, "Enter the phone number.").refine((v) => isValidPhone(toPhoneDigits(v)), "Enter your whole phone number: 10 digits starting with 07, or with the country code.");

/** Something typed in the "email, phone or username" box: a phone must be complete, or the server can only say "not found". */
export const credential = () =>
  z
    .string()
    .trim()
    .min(1, "Enter your email, phone number or username.")
    .refine((v) => !/^[+\d\s()-]+$/.test(v) || isValidPhone(toPhoneDigits(v)), "Enter the whole phone number: 10 digits starting with 07, or with the country code.");

export const newPassword = () =>
  z
    .string()
    .min(8, "At least 8 characters, with letters and numbers.")
    .refine((v) => /[a-z]/i.test(v) && /\d/.test(v), "Use letters and numbers.");

export const sixDigitCode = (message = "Enter the 6-digit code.") => z.string().trim().regex(/^\d{6}$/, message);

/**
 * The API's answer put where the person will see it: each field's message under its field (red border), and the
 * rest returned for the banner above the button. Fields the form does not have go to the banner too.
 */
export function applyServerErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, fields: readonly Path<T>[]): string | null {
  if (!(error instanceof ApiError)) return "Something went wrong. Try again.";
  const unplaced: string[] = [];
  Object.entries(error.errors).forEach(([key, messages]) => {
    if ((fields as readonly string[]).includes(key)) setError(key as Path<T>, { type: "server", message: messages[0] });
    else if (messages[0]) unplaced.push(messages[0]);
  });
  if (Object.keys(error.errors).length === 0) return error.message;
  return unplaced[0] ?? null;
}
