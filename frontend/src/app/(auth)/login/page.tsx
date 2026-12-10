import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/unfold/auth-form";
import { Spinner } from "@/components/unfold/ui";

export const metadata: Metadata = {
  title: "Log in",
  description: "Log in to your Unfold floor plans, interiors and client walkthroughs.",
};

export default function LoginPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <AuthForm mode="login" />
    </Suspense>
  );
}
