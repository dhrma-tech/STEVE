import { notFound } from "next/navigation";

/** Settings sections are real routes (integrations, memory, usage); anything else under /settings is a 404. */
export default function UnknownSettingsSection() {
  notFound();
}
