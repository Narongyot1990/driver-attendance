"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { addEmployeesAction } from "@/app/employees/actions";

type Row = { nationalId: string; flsId: string; name: string; site: string };
type Site = { code: string; name: string };

function emptyRow(firstSite: string): Row {
  return { nationalId: "", flsId: "", name: "", site: firstSite };
}

export default function AddEmployeesModal({ sites }: { sites: Site[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rows, setRows] = useState<Row[]>(() => {
    const first = sites[0]?.code ?? "";
    return [emptyRow(first), emptyRow(first), emptyRow(first)];
  });

  function updateRow(index: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  function addRow() {
    setRows((prev) => [...prev, emptyRow(sites[0]?.code ?? "")]);
  }

  function removeRow(index: number) {
    setRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));
  }

  function reset() {
    const first = sites[0]?.code ?? "";
    setRows([emptyRow(first), emptyRow(first), emptyRow(first)]);
  }

  async function handleConfirm() {
    const valid = rows
      .filter((r) => r.flsId.trim() && r.name.trim())
      .map((r) => ({
        flsId: r.flsId.trim().toUpperCase(),
        nationalId: r.nationalId.trim(),
        name: r.name.trim(),
        site: r.site,
      }));

    if (valid.length === 0) {
      setOpen(false);
      return;
    }

    setSaving(true);
    await addEmployeesAction(valid);
    setSaving(false);
    reset();
    setOpen(false);
    router.refresh();
  }

  function handleCancel() {
    reset();
    setOpen(false);
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-800"
      >
        + Add employees
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col gap-4 rounded-2xl bg-white p-6 shadow-xl">
            <div>
              <h2 className="text-lg font-bold text-gray-900">Add employees</h2>
              <p className="text-xs text-gray-500">
                Fill in each row, then Confirm. Rows without an FLS ID and name are ignored.
              </p>
            </div>

            <div className="overflow-auto rounded-xl border border-gray-200">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-gray-50">
                    <Th>National ID</Th>
                    <Th>FLS ID</Th>
                    <Th>Driver name</Th>
                    <Th>Site</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <tr key={i} className="border-t border-gray-100">
                      <Td>
                        <input
                          value={row.nationalId}
                          onChange={(e) => updateRow(i, { nationalId: e.target.value })}
                          placeholder="1234567890123"
                          maxLength={13}
                          className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                        />
                      </Td>
                      <Td>
                        <input
                          value={row.flsId}
                          onChange={(e) => updateRow(i, { flsId: e.target.value })}
                          placeholder="FLS000"
                          className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                        />
                      </Td>
                      <Td>
                        <input
                          value={row.name}
                          onChange={(e) => updateRow(i, { name: e.target.value })}
                          placeholder="Firstname Lastname"
                          className="w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                        />
                      </Td>
                      <Td>
                        <select
                          value={row.site}
                          onChange={(e) => updateRow(i, { site: e.target.value })}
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
                        <button
                          onClick={() => removeRow(i)}
                          aria-label={`Remove row ${i + 1}`}
                          className="rounded-md px-2 py-1 text-xs text-gray-400 hover:bg-red-50 hover:text-red-600"
                        >
                          &#10005;
                        </button>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <button
              onClick={addRow}
              className="self-start rounded-lg border border-dashed border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50"
            >
              + Add more
            </button>

            <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
              <button
                onClick={handleCancel}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirm}
                disabled={saving}
                className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-50"
              >
                {saving ? "Saving…" : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Th({ children }: { children?: React.ReactNode }) {
  return (
    <th className="whitespace-nowrap px-2.5 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400">
      {children}
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-2.5 py-2">{children}</td>;
}
