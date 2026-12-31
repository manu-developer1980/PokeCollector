// Acciones de suscripción compartidas por todos los componentes de UI.
// Regla central: un usuario SIN suscripción activa pasa por Stripe Checkout;
// un usuario CON suscripción activa cambia de plan in situ (nunca un segundo
// checkout, que crearía una segunda suscripción).

import { supabase } from "../../supabase/supabase";
import { SUBSCRIPTION_PLANS } from "./stripe";
import type { Subscription } from "@/hooks/useSubscription";

export type SelectPlanResult =
  | { kind: "redirect" } // se ha redirigido a Stripe Checkout
  | { kind: "changed"; planType: string } // plan cambiado in situ
  | { kind: "scheduled-cancel" } // downgrade a gratis: se cancela a fin de período
  | { kind: "noop" }; // nada que hacer (ya en ese plan / ya gratuito)

/** Lee el mensaje de error del body de una FunctionsHttpError de supabase-js. */
async function readFunctionError(error: unknown): Promise<{
  message: string;
  code?: string;
  subscriptionId?: string;
}> {
  const context = (error as { context?: Response })?.context;
  if (context && typeof context.json === "function") {
    try {
      const body = await context.json();
      return {
        message: body.error ?? "Error desconocido",
        code: body.code,
        subscriptionId: body.subscriptionId,
      };
    } catch {
      // body no era JSON; caemos al mensaje genérico
    }
  }
  return { message: (error as Error)?.message ?? "Error desconocido" };
}

/**
 * Suscripción de PAGO activa. Ojo: initialize-user crea a cada usuario una
 * suscripción Stripe del plan gratuito (Aprendiz), así que tener
 * stripe_subscription_id NO implica tener tarjeta guardada ni plan de pago.
 * Tratarla como activa hacía que el upgrade mostrara «se te cobrará en tu
 * tarjeta guardada» en vez de abrir Stripe Checkout (QA 2026-12-31).
 */
export function hasActivePaidSubscription(
  subscription: Subscription | null
): boolean {
  if (!subscription?.is_active || !subscription?.stripe_subscription_id) {
    return false;
  }
  const planType = (subscription.plan_type || "").toLowerCase();
  if (planType === "aprendiz" || planType === "free") return false;
  if (subscription.stripe_price_id === SUBSCRIPTION_PLANS.APRENDIZ) {
    return false;
  }
  return true;
}

/**
 * Selecciona un plan para el usuario actual.
 * - Sin suscripción activa → redirige a Stripe Checkout (no retorna si va bien).
 * - Con suscripción activa → cambia el plan in situ vía change-subscription.
 * - Plan gratuito con suscripción activa → cancela a fin de período.
 */
export async function selectPlan(
  priceId: string,
  subscription: Subscription | null
): Promise<SelectPlanResult> {
  const isFreePlan = priceId === SUBSCRIPTION_PLANS.APRENDIZ;

  if (!hasActivePaidSubscription(subscription)) {
    if (isFreePlan) {
      return { kind: "noop" };
    }
    await startCheckout(priceId);
    return { kind: "redirect" };
  }

  if (subscription!.stripe_price_id === priceId) {
    return { kind: "noop" };
  }

  try {
    const result = await changePlan(
      subscription!.stripe_subscription_id!,
      priceId
    );
    return isFreePlan
      ? { kind: "scheduled-cancel" }
      : { kind: "changed", planType: result.plan_type };
  } catch (error) {
    // La BD creía que había suscripción de pago pero Stripe no tiene método
    // de pago al que cobrar («no attached payment source»): en vez de
    // enseñar ese error, abrir Checkout para que introduzca la tarjeta
    // (QA ronda 3, 2026-12-31). Solo en upgrade; en downgrade a gratis el
    // error se propaga tal cual.
    if (!isFreePlan && isMissingPaymentMethodError(error)) {
      await startCheckout(priceId);
      return { kind: "redirect" };
    }
    throw error;
  }
}

/** Error de Stripe cuando el customer no tiene método de pago al que cobrar. */
function isMissingPaymentMethodError(error: unknown): boolean {
  const message = (error as Error)?.message ?? "";
  return /no attached payment source|default payment method|missing.*payment method/i.test(
    message
  );
}

/** Redirige a Stripe Checkout para una primera suscripción. */
export async function startCheckout(priceId: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke(
    "create-stripe-checkout",
    {
      body: {
        priceId,
        successUrl: `${window.location.origin}/checkout-success`,
        cancelUrl: `${window.location.origin}/pricing`,
      },
    }
  );

  if (error) {
    const details = await readFunctionError(error);
    // 409 = ya hay suscripción de PAGO activa (create-stripe-checkout ya no
    // bloquea por la gratuita Aprendiz). No caer a changePlan a ciegas: era
    // la ruta que intentaba cobrar a la sub gratuita y Stripe respondía
    // «no attached payment source» sin abrir Checkout (QA ronda 3). El
    // cambio in situ solo lo decide selectPlan con suscripción de pago.
    if (details.code === "SUBSCRIPTION_EXISTS") {
      throw new Error(
        "Ya tienes una suscripción de pago activa; cambia de plan desde tu cuenta."
      );
    }
    throw new Error(details.message);
  }

  if (!data?.url) {
    throw new Error("Stripe no devolvió la URL de checkout");
  }
  window.location.href = data.url;
}

/** Cambia el plan de una suscripción existente in situ. */
export async function changePlan(
  subscriptionId: string,
  newPriceId: string
): Promise<{ plan_type: string; cancel_at_period_end: boolean }> {
  const { data, error } = await supabase.functions.invoke(
    "change-subscription",
    {
      body: { subscriptionId, newPriceId },
    }
  );

  if (error) {
    const details = await readFunctionError(error);
    throw new Error(details.message);
  }
  return data;
}

/** Cancela la suscripción del usuario al final del período en curso. */
export async function cancelSubscription(
  subscriptionId: string
): Promise<void> {
  const { data: _data, error } = await supabase.functions.invoke(
    "cancel-subscription",
    {
      body: { subscriptionId },
    }
  );

  if (error) {
    const details = await readFunctionError(error);
    throw new Error(details.message);
  }
}

/** Abre el Billing Portal de Stripe (facturas, método de pago, cancelación). */
export async function openBillingPortal(returnUrl?: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke(
    "create-portal-session",
    {
      body: { returnUrl: returnUrl ?? window.location.href },
    }
  );

  if (error) {
    const details = await readFunctionError(error);
    throw new Error(details.message);
  }
  if (!data?.url) {
    throw new Error("Stripe no devolvió la URL del portal");
  }
  window.location.href = data.url;
}
