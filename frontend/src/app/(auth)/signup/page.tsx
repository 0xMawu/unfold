import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/unfold/auth-form";
import { Spinner } from "@/components/unfold/ui";

export const metadata: Metadata = {
  title: "Create your account",
  description: "Create an Unfold account and turn your first floor plan into a 3D walkthrough.",
};

export default function SignupPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <AuthForm mode="signup" />
    </Suspense>
  );
}
