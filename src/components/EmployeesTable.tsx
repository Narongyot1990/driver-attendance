"use client";

import { updateEmployeeAction, removeEmployeeAction, type EmployeeRow } from "@/app/employees/actions";

type Site = { code: string; name: string };

export default function EmployeesTable({ employees, sites, onChanged }: { employees: EmployeeRow[]; sites: Site[]; onChanged: () => Promise<void> }) {

  async function handleUpdate(id: string, patch: Parameters<typeof updateEmployeeAction>[1]) {
    await updateEmployeeAction(id, patch);
    await onChanged();
  }

  async function handleRemove(id: string) {
    await removeEmployeeAction(id);
    await onChanged();
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-gray-50">
              <Th>National ID</Th>
              <Th>FLS ID</Th>
              <Th>Driver name</Th>
              <Th>Site</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {employees.map((e) => (
              <tr key={e.id} className={`border-t border-gray-100 ${e.active ? "" : "bg-gray-50/70"}`}>
                <Td>
                  <input
                    defaultValue={e.nationalId}
                    maxLength={13}
                    onBlur={(ev) => handleUpdate(e.id, { nationalId: ev.target.value.trim() })}
                    className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                  />
                </Td>
                <Td>
                  <span className="px-2 py-1.5 text-sm font-semibold text-gray-700">{e.id}</span>
                </Td>
                <Td>
                  <input
                    defaultValue={e.name}
                    onBlur={(ev) => handleUpdate(e.id, { name: ev.target.value.trim() })}
                    className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                  />
                </Td>
                <Td>
                  <select
                    defaultValue={e.site ?? ""}
                    onChange={(ev) => handleUpdate(e.id, { site: ev.target.value })}
                    className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                  >
                    {sites.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code}
                      </option>
                    ))}
                  </select>
                </Td>
                <Td>
                  <select
                    value={e.active ? "active" : "inactive"}
                    onChange={(ev) => handleUpdate(e.id, { active: ev.target.value === "active" })}
                    className={`w-full rounded-md border px-2 py-1.5 text-sm font-semibold ${e.active ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-gray-300 bg-gray-100 text-gray-600"}`}
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </Td>
                <Td>
                  <button
                    onClick={() => handleRemove(e.id)}
                    className="rounded-md px-2.5 py-1 text-xs font-semibold text-gray-400 hover:bg-red-50 hover:text-red-600"
                  >
                    Remove
                  </button>
                </Td>
              </tr>
            ))}
            {employees.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3.5 py-10 text-center text-sm text-gray-400">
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
    <th className="whitespace-nowrap px-3.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400">
      {children}
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-3.5 py-2.5 align-middle">{children}</td>;
}
