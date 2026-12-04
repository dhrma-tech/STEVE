import { Suspense } from "react";
import { Work } from "./work";

export const metadata = { title: "Work" };

export default function WorkPage() {
  return (
    <Suspense>
      <Work />
    </Suspense>
  );
}
