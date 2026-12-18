"use client";

import { useState, type FormEvent } from "react";
import { updateEmployeeAction, removeEmployeeAction, type EmployeeRow } from "@/app/employees/actions";
import MasterDataDialog from "./MasterDataDialog";
import { MasterDataTable, masterDataBadgeClass, masterDataCellClass, masterDataTableClass } from "./MasterDataLayout";
import { buttonClass, controlClass, labelClass, tableHeadClass, tableHeadingClass, tableHoverClass } from "./ui-styles";

type Site = { code: string; name: string };

export default function EmployeesTable({ employees, total, sites, onChanged }: {
  employees: EmployeeRow[]; total: number; sites: Site[]; onChanged: () => Promise<void>;
}) {
  const [editor, setEditor] = useState<EmployeeRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const inputClass = `${controlClass} w-full`;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name") ?? "").trim();
    if (!name) {
      setFormError("Driver name is required.");
      return;
    }
    const nationalId = String(fields.get("nationalId") ?? "").trim();
    const site = String(fields.get("site") ?? "");
    const resignationDate = String(fields.get("resignationDate") ?? "") || null;
    const patch = {
      ...(name !== editor.name && { name }),
      ...(nationalId !== editor.nationalId && { nationalId }),
      ...(site !== (editor.site ?? "") && { site }),
      ...(resignationDate !== editor.resignationDate && { resignationDate }),
    };
    setSaving(true);
    setFormError("");
    try {
      if (Object.keys(patch).length) {
        await updateEmployeeAction(editor.id, patch);
        await onChanged();
      }
      setEditor(null);
    } catch {
      setFormError("Could not save the driver. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(driver: EmployeeRow) {
    if (!window.confirm(`Remove ${driver.name} (${driver.id})? This permanently deletes their master-data record.`)) return;
    setRemoving(driver.id);
    setError("");
    try {
      await removeEmployeeAction(driver.id);
      await onChanged();
    } catch {
      setError("Could not remove the driver. Try again.");
    } finally {
      setRemoving(null);
    }
  }

  return (
    <>
      {error && <p role="alert" className="shrink-0 text-xs text-rose-800">{error}</p>}
      <MasterDataTable label="Drivers" visible={employees.length} total={total}>
        <table className={`${masterDataTableClass} min-w-[55rem]`}>
          <colgroup><col /><col className="w-36" /><col className="w-24" /><col className="w-32" /><col className="w-36" /><col className="w-36" /></colgroup>
          <thead className={`${tableHeadClass} sticky top-0 z-10`}>
            <tr>
              {["Driver / FLS ID", "National ID", "CPO", "Resignation date", "Employment status", "Actions"].map((heading) => (
                <th key={heading} scope="col" className={`${tableHeadingClass} ${heading === "Actions" ? "text-right" : ""}`}>{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {employees.map((driver) => (
              <tr key={driver.id} className={tableHoverClass}>
                <th scope="row" className={`${masterDataCellClass} text-left font-semibold`}>
                  <span className="block truncate" title={driver.name}>{driver.name}</span>
                  <small className="block text-[11px] font-normal text-[#405b78]">{driver.id}</small>
                </th>
                <td className={`${masterDataCellClass} tabular-nums`}>{driver.nationalId || "—"}</td>
                <td className={masterDataCellClass}>{driver.site
                  ? <span className={`${masterDataBadgeClass} bg-[#edf5fc] text-[#175484]`}>{driver.site}</span>
                  : <span className="text-[#405b78]">Unassigned</span>}</td>
                <td className={`${masterDataCellClass} tabular-nums`}>{driver.resignationDate?.split("-").reverse().join("/") ?? "—"}</td>
                <td className={masterDataCellClass}>
                  <span className={`${masterDataBadgeClass} ${driver.active ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>
                    {driver.active ? (driver.resignationDate ? "Notice given" : "Active") : "Resigned"}
                  </span>
                </td>
                <td className={masterDataCellClass}>
                  <div className="flex justify-end gap-1">
                    <button type="button" onClick={() => { setFormError(""); setEditor(driver); }} className={`${buttonClass} h-7`}>Edit</button>
                    <button type="button" onClick={() => void remove(driver)} disabled={removing !== null}
                      className={`${buttonClass} h-7 text-rose-800 enabled:hover:bg-rose-50`}>{removing === driver.id ? "Removing…" : "Remove"}</button>
                  </div>
                </td>
              </tr>
            ))}
            {!employees.length && <tr><td colSpan={6} className="px-3 py-8 text-center text-[#405b78]">No drivers match your filters.</td></tr>}
          </tbody>
        </table>
      </MasterDataTable>
      {editor && (
        <MasterDataDialog title={`Edit driver · ${editor.id}`} saving={saving} error={formError} onClose={() => setEditor(null)} onSubmit={save}>
          <label><span className={labelClass}>Driver name</span><input name="name" defaultValue={editor.name} className={inputClass} required /></label>
          <label><span className={labelClass}>National ID</span><input name="nationalId" inputMode="numeric" maxLength={13} defaultValue={editor.nationalId} className={inputClass} /></label>
          <label><span className={labelClass}>CPO</span>
            <select name="site" defaultValue={editor.site ?? ""} className={inputClass}>
              {!editor.site && <option value="">Unassigned</option>}
              {editor.site && !sites.some((site) => site.code === editor.site) && <option value={editor.site}>{editor.site}</option>}
              {sites.map((site) => <option key={site.code} value={site.code}>{site.code} · {site.name}</option>)}
            </select>
          </label>
          <label><span className={labelClass}>Resignation date</span><input name="resignationDate" type="date" defaultValue={editor.resignationDate ?? ""} className={inputClass} /></label>
        </MasterDataDialog>
      )}
    </>
  );
}
