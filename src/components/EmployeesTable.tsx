"use client";

import { useState } from "react";
import { updateEmployeeAction, removeEmployeeAction, type EmployeeRow } from "@/app/employees/actions";
import { todayBangkok } from "@/lib/date";

type Site = { code: string; name: string };

const cell = "border border-gray-200 px-2 py-1 align-middle";
const cellInput = "w-full rounded border border-gray-300 bg-white px-1.5 py-1 text-sm focus-visible:outline-2 focus-visible:outline-blue-600";

export default function EmployeesTable({ employees, sites, onChanged }: { employees: EmployeeRow[]; sites: Site[]; onChanged: () => Promise<void> }) {
  const today = todayBangkok();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);

  async function handleUpdate(id: string, patch: Parameters<typeof updateEmployeeAction>[1]) {
    await updateEmployeeAction(id, patch);
    await onChanged();
  }

  async function handleRemove(id: string, name: string) {
    setMenuId(null);
    if (!window.confirm(`Remove ${name} (${id})? This permanently deletes their master-data record.`)) return;
    await removeEmployeeAction(id);
    await onChanged();
  }

  return (
    <div className="overflow-hidden rounded-lg border border-gray-300 bg-white">
      <div className="max-h-[75dvh] overflow-auto">
        <table className="w-full table-fixed border-collapse text-sm select-none">
          <colgroup>
            <col className="w-36" /><col className="w-24" /><col className="w-56" /><col className="w-24" />
            <col className="w-36" /><col className="w-44" /><col className="w-10" />
          </colgroup>
          <thead className="sticky top-0 z-10 bg-gray-100">
            <tr>
              <Th>National ID</Th>
              <Th>FLS ID</Th>
              <Th>Driver name</Th>
              <Th>Site</Th>
              <Th>Resignation date</Th>
              <Th>Employment status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {employees.map((e, index) => {
              const editing = editingId === e.id;
              const resigned = !!e.resignationDate && e.resignationDate <= today;
              return (
                <tr key={e.id} className={`${index % 2 ? "bg-gray-50/60" : "bg-white"} ${editing ? "bg-blue-50/40" : "hover:bg-blue-50/30"}`}>
                  <td className={cell}>
                    {editing ? (
                      <input defaultValue={e.nationalId} maxLength={13} onBlur={(ev) => handleUpdate(e.id, { nationalId: ev.target.value.trim() })} className={cellInput} />
                    ) : <span className="block truncate font-mono text-xs text-gray-700">{e.nationalId || "—"}</span>}
                  </td>
                  <td className={`${cell} font-semibold text-gray-800`}>{e.id}</td>
                  <td className={cell}>
                    {editing ? (
                      <input defaultValue={e.name} onBlur={(ev) => handleUpdate(e.id, { name: ev.target.value.trim() })} className={cellInput} />
                    ) : <span className="block truncate">{e.name}</span>}
                  </td>
                  <td className={cell}>
                    {editing ? (
                      <select defaultValue={e.site ?? ""} onChange={(ev) => handleUpdate(e.id, { site: ev.target.value })} className={cellInput}>
                        {sites.map((s) => <option key={s.code} value={s.code}>{s.code}</option>)}
                      </select>
                    ) : (e.site ?? "—")}
                  </td>
                  <td className={cell}>
                    {editing ? (
                      <input type="date" defaultValue={e.resignationDate ?? ""} onChange={(ev) => handleUpdate(e.id, { resignationDate: ev.target.value || null })} className={cellInput} />
                    ) : (e.resignationDate ?? "—")}
                  </td>
                  <td className={cell}>
                    <span className={`inline-flex rounded px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap ${resigned ? "bg-gray-200 text-gray-600" : "bg-emerald-50 text-emerald-800"}`}>
                      {resigned ? `Resigned ${e.resignationDate}` : e.resignationDate ? `Active · leaving ${e.resignationDate}` : "Active"}
                    </span>
                  </td>
                  <td className={`${cell} relative text-center`}>
                    <button type="button" aria-label="Row actions" aria-haspopup="menu" aria-expanded={menuId === e.id}
                      onClick={() => setMenuId(menuId === e.id ? null : e.id)}
                      className="rounded px-1.5 py-1 text-gray-500 hover:bg-gray-200">
                      ⋯
                    </button>
                    {menuId === e.id && (
                      <>
                        <div className="fixed inset-0 z-10" onClick={() => setMenuId(null)} />
                        <div role="menu" className="absolute top-full right-1 z-20 w-32 rounded-md border border-gray-200 bg-white py-1 text-left text-sm shadow-lg">
                          <button role="menuitem" type="button" onClick={() => { setEditingId(editing ? null : e.id); setMenuId(null); }}
                            className="block w-full px-3 py-1.5 text-left font-medium text-gray-700 hover:bg-gray-100">
                            {editing ? "Done editing" : "Edit"}
                          </button>
                          <button role="menuitem" type="button" onClick={() => handleRemove(e.id, e.name)}
                            className="block w-full px-3 py-1.5 text-left font-medium text-red-600 hover:bg-red-50">
                            Remove
                          </button>
                        </div>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
            {employees.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3.5 py-10 text-center text-sm text-gray-400">
                  No employees match this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Th({ children }: { children?: React.ReactNode }) {
  return (
    <th className="whitespace-nowrap border border-gray-300 px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500">
      {children}
    </th>
  );
}
