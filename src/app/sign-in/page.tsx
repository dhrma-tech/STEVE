import { Suspense } from "react";
import { ClientOnly } from "@/ui/client-only";
import { SignIn } from "./sign-in";

export const metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <Suspense>
      <ClientOnly>
        <SignIn />
      </ClientOnly>
    </Suspense>
  );
}
