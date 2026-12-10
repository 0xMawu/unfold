import { z } from "zod";

export const MAX_UPLOAD_MB = 50;
export const ACCEPTED_EXT = [".png", ".jpg", ".jpeg", ".pdf", ".dxf"];

export const loginSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

export const registerSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(120),
  email: z.email("Enter a valid email address"),
  password: z
    .string()
    .min(8, "Use at least 8 characters")
    .max(128)
    .refine((v) => !/^[a-zA-Z]+$/.test(v) && !/^\d+$/.test(v), "Mix letters with numbers or symbols"),
});

const optionalNumber = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || (!Number.isNaN(Number(v)) && Number(v) >= min && Number(v) <= max), `${label} must be between ${min} and ${max}`);

export const generationSchema = z.object({
  wallHeight: optionalNumber(2, 6, "Wall height"),
  referenceWidth: optionalNumber(1.1, 500, "Building width"),
});

export function validatePlanFile(file: File): string | null {
  const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  if (!ACCEPTED_EXT.includes(ext)) return "Upload a PNG, JPG, PDF or DXF floor plan.";
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `Files must be ${MAX_UPLOAD_MB} MB or smaller.`;
  if (file.size === 0) return "That file is empty.";
  return null;
}

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}
