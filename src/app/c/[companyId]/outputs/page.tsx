import { Suspense } from "react";
import { Outputs } from "./outputs";

export const metadata = { title: "Outputs" };

export default function OutputsPage() {
  return (
    <Suspense>
      <Outputs />
    </Suspense>
  );
}
