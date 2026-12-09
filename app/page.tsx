import { Terminal } from "@/components/Terminal";
import { readArchiveDates, readSnapshot } from "@/lib/snapshots";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [snapshot, dates] = await Promise.all([
    readSnapshot(),
    readArchiveDates(),
  ]);
  return <Terminal initialSnapshot={snapshot} initialDates={dates} />;
}
