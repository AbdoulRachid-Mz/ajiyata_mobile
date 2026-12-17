import errors from "@/configs/locales/errors.json";
import i18n from "@/configs/i18n";

type FirebaseErrorsType = {
  [key: string]: string; // Typage pour chaque code d'erreur
};

type FirebaseErrors = {
  [key: string]: FirebaseErrorsType; // Typage pour chaque méthode Firebase
};

const firebaseErrors: FirebaseErrors = {
  ...errors,
  unknown: {
    unknown: errors.unknown,
  },
};

// Code suffix -> i18n key (auth.errors.* in all 5 locales, Phase I)
const KEY_BY_SUFFIX: Record<string, string> = {
  "email-already-in-use": "auth.errors.email_already_in_use",
  "invalid-email": "auth.errors.invalid_email",
  "user-disabled": "auth.errors.user_disabled",
  "user-not-found": "auth.errors.user_not_found",
  "wrong-password": "auth.errors.wrong_password",
  "too-many-requests": "auth.errors.too_many_requests",
  "operation-not-allowed": "auth.errors.operation_not_allowed",
  "weak-password": "auth.errors.weak_password",
  "network-request-failed": "auth.errors.network_error",
  "requires-recent-login": "auth.errors.requires_recent_login",
};

/**
 * Récupère le message d'erreur Firebase localisé selon le code d'erreur.
 * @param method - Le nom de la méthode Firebase utilisée (ex: 'createUserWithEmailAndPassword').
 * @param errorCode - Le code d'erreur renvoyé par Firebase (ex: 'auth/invalid-email').
 * @returns Le message d'erreur localisé ou un message par défaut si l'erreur n'est pas reconnue.
 */
export function getFirebaseErrorMessage(method: string, errorCode: string): string {
  const suffix = errorCode.replace(/^auth\//, "");
  const key = KEY_BY_SUFFIX[suffix];
  if (key) {
    const translated = String(i18n.t(key));
    if (translated && translated !== key) return translated;
  }

  // Fallback legacy (errors.json, par méthode) puis erreur inconnue localisée
  if (firebaseErrors[method]?.[errorCode]) {
    return firebaseErrors[method][errorCode];
  }
  const unknown = String(i18n.t("auth.errors.unknown"));
  return unknown && unknown !== "auth.errors.unknown" ? unknown : firebaseErrors.unknown.unknown;
}
