export const reviewActionStatus = {
  id: "NEEDS_REVIEW", label: "Needs review", tone: "border-amber-100 bg-amber-50 text-amber-900", closesCase: false,
} as const;

export const actionStatuses = [
  { id: "OPEN", label: "Open", tone: "border-rose-100 bg-rose-50 text-rose-900", closesCase: false },
  { id: "IN_PROGRESS", label: "In progress", tone: "border-blue-100 bg-blue-50 text-blue-900", closesCase: false },
  { id: "ESCALATED", label: "Escalated", tone: "border-amber-100 bg-amber-50 text-amber-900", closesCase: false },
  { id: "RESOLVED", label: "Resolved", tone: "border-emerald-100 bg-emerald-50 text-emerald-900", closesCase: true },
  reviewActionStatus,
] as const;
export const initialActionStatus = actionStatuses[0].id;
export const closedActionStatuses = actionStatuses.filter((status) => status.closesCase).map((status) => status.id);
export function actionStatusDetails(id: string | null) {
  return actionStatuses.find((status) => status.id === id);
}
export const actionOwners = ["Unassigned", "Dispatcher", "Site Leader", "Safety"] as const;
export const actionOutcomes = ["Confirmed non-compliance", "Legitimate operational explanation", "Data or system issue", "Insufficient evidence"] as const;

export type OperationalActionRow = {
  id: string;
  employeeCode: string;
  employeeName: string;
  siteCode: string;
  testAt: string;
  reportDate: string;
  alcoholValue: number;
  alcoholState: number;
  status: string | null;
  revision: number;
  owner: typeof actionOwners[number];
  resolvedOn?: string;
  history: { status: string; owner: string; operator: string; notes: string; outcome: string; recordedAt: string }[];
};
