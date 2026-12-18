"use client";

import { updateEmployeeAction, removeEmployeeAction, type EmployeeRow } from "@/app/employees/actions";
import { todayBangkok } from "@/lib/date";

type Site = { code: string; name: string };

export default function EmployeesTable({ employees, sites, onChanged }: { employees: EmployeeRow[]; sites: Site[]; onChanged: () => Promise<void> }) {
  const today = todayBangkok();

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
              <Th>Resignation date</Th>
              <Th>Employment status</Th>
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
                  <input
                    type="date"
                    defaultValue={e.resignationDate ?? ""}
                    onChange={(ev) => handleUpdate(e.id, { resignationDate: ev.target.value || null })}
                    className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                  />
                </Td>
                <Td>
                  {(() => {
                    const resigned = !!e.resignationDate && e.resignationDate <= today;
                    return (
                      <span className={`inline-flex rounded-md px-2 py-1 text-xs font-semibold whitespace-nowrap ${resigned ? "bg-gray-100 text-gray-600" : "bg-emerald-50 text-emerald-800"}`}>
                        {resigned ? `Resigned ${e.resignationDate}` : e.resignationDate ? `Active · leaving ${e.resignationDate}` : "Active"}
                      </span>
                    );
                  })()}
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
    <th className="whitespace-nowrap px-3.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400">
      {children}
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-3.5 py-2.5 align-middle">{children}</td>;
}
