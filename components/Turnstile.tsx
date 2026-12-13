"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

interface TurnstileAPI {
  render: (
    container: HTMLElement,
    options: Record<string, unknown>
  ) => string;
  remove: (id: string) => void;
}

export default function Turnstile({
  onToken,
}: {
  onToken: (token: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  useEffect(() => {
    if (!ready || !container.current || !siteKey) return;

    const api = (
      window as Window & { turnstile?: TurnstileAPI }
    ).turnstile;

    if (!api) {
      setFailed(true);
      return;
    }

    let id: string;

    try {
      id = api.render(container.current, {
        sitekey: siteKey,
        action: "contact",
        theme: "light",
        size: "flexible",
        callback: (token: string) => {
          setFailed(false);
          onToken(token);
        },
        "expired-callback": () => onToken(""),
        "timeout-callback": () => onToken(""),
        "error-callback": () => {
          onToken("");
          setFailed(true);
        },
        "refresh-expired": "auto",
        "refresh-timeout": "auto",
        retry: "auto",
      });
    } catch {
      onToken("");
      setFailed(true);
      return;
    }

    return () => {
      api.remove(id);
    };
  }, [ready, siteKey, onToken]);

  return (
    <div className="space-y-2">
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onReady={() => setReady(true)}
        onError={() => {
          onToken("");
          setFailed(true);
        }}
      />

      <div ref={container} />

      {(!siteKey || failed) && (
        <p role="alert" className="text-red-500 text-sm">
          Security verification is unavailable. Please try
          refreshing the page or contact us directly.
        </p>
      )}
    </div>
  );
}
