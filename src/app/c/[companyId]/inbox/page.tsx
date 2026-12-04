import { Suspense } from "react";
import { Inbox } from "./inbox";

export const metadata = { title: "Inbox" };

export default function InboxPage() {
  return (
    <Suspense>
      <Inbox />
    </Suspense>
  );
}
