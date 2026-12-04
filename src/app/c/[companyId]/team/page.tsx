import { Suspense } from "react";
import { Team } from "./team";

export const metadata = { title: "Team" };

export default function TeamPage() {
  return (
    <Suspense>
      <Team />
    </Suspense>
  );
}
