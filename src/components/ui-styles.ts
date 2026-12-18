// Attendance controls and surfaces are shared by the operational and master-data pages.
export const workspaceClass = "flex w-full min-w-0 flex-1 flex-col gap-3 bg-white px-2.5 py-3 sm:px-4";
export const titleClass = "text-xl leading-tight font-bold text-slate-950";
export const controlClass = "h-9 rounded-md border border-[#cbd9ea] bg-white px-2.5 text-xs text-slate-900 focus-visible:outline-2 focus-visible:outline-[#1467b1]";
export const buttonClass = `${controlClass} whitespace-nowrap enabled:hover:bg-[#edf5fc] disabled:opacity-50`;
export const primaryButtonClass = "inline-flex h-9 items-center justify-center rounded-md bg-[#1467b1] px-3 text-xs font-semibold whitespace-nowrap text-white enabled:hover:bg-[#175484] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1467b1] disabled:opacity-50";
export const labelClass = "mb-1 block text-[11px] font-medium text-[#405b78]";
export const toolbarClass = "rounded-lg border border-[#d6e2f0] bg-[#f4f7fb] p-3";
export const panelClass = "rounded-lg border border-[#d6e2f0] bg-white";
export const tableHeadClass = "bg-[#f1f5fa] text-[#405b78]";
export const tableHeadingClass = "border-b border-[#dce6f1] px-2.5 py-2.5 text-left text-[11px] leading-tight font-medium";
export const rowBorderClass = "divide-y divide-[#e0e8f0]";
export const tableHoverClass = "hover:bg-[#f7faff]";
export const tabGroupClass = "flex w-fit gap-1 rounded-lg border border-[#d6e2f0] bg-[#f4f7fb] p-1";

export function tabClass(active: boolean) {
  return `rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#1467b1] ${active ? "bg-[#1467b1] text-white" : "text-[#405b78] hover:bg-[#eaf3fc]"}`;
}
