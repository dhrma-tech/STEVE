import { Reader } from "./reader";

export const metadata = { title: "Output" };

export default async function OutputPage({ params }: { params: Promise<{ artifactId: string }> }) {
  const { artifactId } = await params;
  return <Reader artifactId={artifactId} />;
}
