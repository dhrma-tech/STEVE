import { Settings } from "../settings";

export const metadata = { title: "Settings" };

/** Older links point at /settings/integrations and /settings/memory, which the new UI does not have yet. */
export default async function SettingsSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  return <Settings missingSection={section} />;
}
