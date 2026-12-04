import { Suspense } from "react";
import { ClientOnly } from "@/ui/client-only";
import { Start } from "./start";

export const metadata = { title: "Start a company" };

export default function StartPage() {
  return (
    <Suspense>
      <ClientOnly>
        <Start />
      </ClientOnly>
    </Suspense>
  );
}
