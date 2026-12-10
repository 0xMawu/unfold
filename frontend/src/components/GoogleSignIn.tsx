"use client";

/* "Sign in with Google" via Google Identity Services. Shown only when the server has GOOGLE_CLIENT_ID set.
   Google returns a signed ID token, which the API verifies before starting a normal session. */

import { useEffect, useRef, useState } from "react";
import { api, errorMessage, type PublicConfig } from "@/lib/api";
import { useAuth } from "@/store/auth";

type Gsi = {
  accounts: {
    id: {
      initialize: (o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string }) => void;
      renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
    };
  };
};

const SCRIPT = "https://accounts.google.com/gsi/client";

function loadScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if ((window as unknown as { google?: Gsi }).google?.accounts) return resolve();
    let s = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`);
    if (!s) {
      s = document.createElement("script");
      s.src = SCRIPT;
      s.async = true;
      document.head.appendChild(s);
    }
    s.addEventListener("load", () => resolve());
    s.addEventListener("error", () => reject(new Error("Couldn't load Google sign-in.")));
  });
}

export function GoogleSignIn({ onDone, onError }: { onDone: () => void; onError: (msg: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const loginWithGoogle = useAuth((s) => s.loginWithGoogle);

  useEffect(() => {
    api<PublicConfig>("/api/config").then((c) => setClientId(c.google_client_id)).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!clientId || !ref.current) return;
    let cancelled = false;
    loadScript()
      .then(() => {
        if (cancelled || !ref.current) return;
        const google = (window as unknown as { google: Gsi }).google;
        google.accounts.id.initialize({
          client_id: clientId,
          callback: ({ credential }) =>
            loginWithGoogle(credential).then(onDone).catch((e) => onError(errorMessage(e))),
        });
        google.accounts.id.renderButton(ref.current, { theme: "outline", size: "large", shape: "rectangular", width: 360, text: "continue_with", logo_alignment: "center" });
      })
      .catch((e) => onError(e.message));
    return () => {
      cancelled = true;
    };
  }, [clientId, loginWithGoogle, onDone, onError]);

  if (!clientId) return null;
  return (
    <>
      <div className="my-6 flex items-center gap-3">
        <span className="h-px flex-1 bg-border" />
        <span className="text-xs text-muted-foreground">or</span>
        <span className="h-px flex-1 bg-border" />
      </div>
      <div ref={ref} className="flex min-h-11 justify-center" />
    </>
  );
}
