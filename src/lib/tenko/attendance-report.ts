import { revalidateTag, unstable_cache } from "next/cache";
import { fetchAlcoholReport } from "./reports";

async function readReport(startDate: string, endDate: string) {
  const records = await fetchAlcoholReport(startDate, endDate);
  return records.map(({ id, employee_code, checkin_at, alcohol, alc_state }) => ({
    id, employee_code, checkin_at, alcohol, alc_state,
  }));
}

export async function readAttendanceReport(startDate: string, endDate: string, pull = false) {
  const tag = `attendance-tenko:${startDate}:${endDate}`;
  if (pull) {
    // A failed pull leaves the last successful report available to other readers.
    const report = await readReport(startDate, endDate);
    revalidateTag(tag, { expire: 0 });
    return report;
  }
  return unstable_cache(readReport, ["attendance-tenko"], { tags: [tag], revalidate: 15 * 60 })(startDate, endDate);
}
