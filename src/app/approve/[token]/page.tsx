import { OneTap } from "./one-tap";

export const metadata = { title: "Confirm decision" };

export default async function ApprovePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <OneTap token={token} />;
}
