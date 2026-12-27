// @/utils/firebase-auth-utils.ts
import { auth } from "@/configs/firebase/config";
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { getFirebaseErrorMessage } from "./getFirebaseErrorMessage";
import i18n from "@/configs/i18n";

// Import dynamique sécurisé du module natif
let GoogleSignin: any = null;
function ensureGoogleConfigured() {
  if (!GoogleSignin) {
    GoogleSignin = require("@react-native-google-signin/google-signin").GoogleSignin;
  }
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  if (GoogleSignin && webClientId) {
    GoogleSignin.configure({
      webClientId,
      offlineAccess: true,
    });
  }
  return webClientId;
}

try {
  ensureGoogleConfigured();
} catch {
  console.warn("GoogleSignin natif non disponible dans cet environnement.");
}

export interface AuthResponse {
  data?: any;
  error?: {
    code: string;
    message: string;
  };
}

const handleFirebaseError = (
  error: unknown,
  method: string = "unknown"
): { code: string; message: string } => {
  if (error instanceof Error) {
    const errorCode = error.message.split(" ")[0]; // Extraire le code d'erreur
    return {
      code: errorCode,
      message: getFirebaseErrorMessage(method, errorCode),
    };
  }

  return {
    code: "unknown-error",
    message: getFirebaseErrorMessage("unknown", "unknown"),
  };
};

export const firebaseSignUpWithEmail = async (
  email: string,
  password: string
): Promise<AuthResponse> => {
  try {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    return { data: userCredential.user };
  } catch (error) {
    return {
      error: handleFirebaseError(error, "createUserWithEmailAndPassword"),
    };
  }
};

export const firebaseSignInWithEmail = async (
  email: string,
  password: string
): Promise<AuthResponse> => {
  try {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    return { data: userCredential.user };
  } catch (error) {
    return { error: handleFirebaseError(error, "signInWithEmailAndPassword") };
  }
};

export const firebaseSendPasswordResetEmail = async (email: string): Promise<AuthResponse> => {
  try {
    await sendPasswordResetEmail(auth, email);
    return { data: true };
  } catch (error) {
    return { error: handleFirebaseError(error, "sendPasswordResetEmail") };
  }
};

export const firebaseSignInWithGoogle = async () => {
  try {
    const webClientId = ensureGoogleConfigured();
    if (!GoogleSignin) {
      return {
        data: null,
        error: {
          code: "auth/native-module-missing",
          message: String(i18n.t("auth.google_login_failed")),
        },
      };
    }
    if (!webClientId) {
      return {
        data: null,
        error: {
          code: "auth/google-config-missing",
          message: String(
            i18n.t(
              "auth.errors.google_developer_error",
              "Configuration Google Sign-In incomplète (SHA-1 ou Web Client ID)."
            )
          ),
        },
      };
    }

    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();

    const idToken = response.data?.idToken || (response as any).idToken;

    if (!idToken) {
      return {
        data: null,
        error: {
          code: "auth/google-cancelled",
          message: String(i18n.t("auth.errors.google_signin_failed", "Connexion Google annulée.")),
        },
      };
    }

    const credential = GoogleAuthProvider.credential(idToken);
    const userCredential = await signInWithCredential(auth, credential);

    return {
      data: userCredential.user,
      error: null,
    };
  } catch (error: any) {
    const rawMsg = String(error?.message || "");
    const code = String(error?.code || "");
    console.warn("Google Auth warning:", code, rawMsg);

    if (code === "10" || rawMsg.includes("DEVELOPER_ERROR")) {
      return {
        data: null,
        error: {
          code: "auth/google-developer-error",
          message: String(
            i18n.t(
              "auth.errors.google_developer_error",
              "Erreur de configuration Google Sign-In (SHA-1 de signature Android non enregistré dans Firebase)."
            )
          ),
        },
      };
    }
    if (code === "12501" || rawMsg.toLowerCase().includes("cancel")) {
      return {
        data: null,
        error: {
          code: "auth/google-cancelled",
          message: String(i18n.t("auth.errors.google_cancelled", "Connexion Google annulée.")),
        },
      };
    }

    return {
      data: null,
      error: {
        code: code || "unknown",
        message: String(
          i18n.t("auth.errors.google_signin_failed", "Échec de la connexion Google.")
        ),
      },
    };
  }
};

export const firebaseSignOut = async (): Promise<AuthResponse> => {
  try {
    await signOut(auth);
    return { data: true };
  } catch (error) {
    return { error: handleFirebaseError(error, "signOut") };
  }
};
