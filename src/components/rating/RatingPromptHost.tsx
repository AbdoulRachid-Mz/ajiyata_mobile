// src/components/rating/RatingPromptHost.tsx
// Bounded automatic rating prompt host. Evaluates eligibility only on stable
// route changes, never inside onboarding/auth/transaction contexts, and never
// re-prompts during the same app session after showing once.

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "expo-router";

import { RatingDialog } from "@/components/rating/RatingDialog";
import { evaluateRatingEligibility, type RatingPromptContext } from "@/features/rating/rating-core";
import { ratingRepository } from "@/features/rating/rating.repository";

function contextForRoute(pathname: string): RatingPromptContext | null {
  const path = (pathname || "").toLowerCase();
  if (path.includes("onboarding") || path.includes("/auth/")) return null;
  if (path.includes("budget")) return "budgets";
  if (path.includes("goal")) return "goals";
  if (path.includes("about")) return null;
  if (path.includes("setting")) return "settings";
  if (path.includes("dashboard") || path === "/" || path === "") return "dashboard";
  return null;
}

export function RatingPromptHost() {
  const pathname = usePathname();
  const [context, setContext] = useState<RatingPromptContext | null>(null);
  const promptedRef = useRef(false);

  useEffect(() => {
    void ratingRepository.incrementSession().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (promptedRef.current || context) return;
    const routeContext = contextForRoute(pathname || "");
    if (!routeContext) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          if (cancelled || promptedRef.current) return;
          const state = await ratingRepository.getState();
          const result = evaluateRatingEligibility({
            state,
            currentRoute: pathname,
          });
          if (!result.eligible) return;
          await ratingRepository.markPromptShown(routeContext);
          if (cancelled) return;
          promptedRef.current = true;
          setContext(routeContext);
        } catch {
          // eligibility is best-effort; never disrupt navigation
        }
      })();
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pathname, context]);

  return (
    <RatingDialog
      visible={context !== null}
      context={context ?? "dashboard"}
      onClose={() => setContext(null)}
    />
  );
}
