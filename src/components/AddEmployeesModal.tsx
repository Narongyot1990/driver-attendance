"use client";

import { buttonClass, controlClass, panelClass, primaryButtonClass, tableHeadClass, tableHeadingClass } from "./ui-styles";

import { useState } from "react";
import { addEmployeesAction } from "@/app/employees/actions";

type Row = { nationalId: string; flsId: string; name: string; site: string };
type Site = { code: string; name: string };

function emptyRow(firstSite: string): Row {
  return { nationalId: "", flsId: "", name: "", site: firstSite };
}

export default function AddEmployeesModal({ sites, onChanged }: { sites: Site[]; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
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
    setError("");
    try {
      await addEmployeesAction(valid);
      await onChanged();
      reset();
      setOpen(false);
    } catch {
      setError("Could not save the drivers. Try again.");
    } finally {
      setSaving(false);
    }
  }

  function handleCancel() {
    reset();
    setError("");
    setOpen(false);
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={primaryButtonClass}
      >
        Add drivers
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="add-drivers-title"
            className={`${panelClass} flex max-h-[85dvh] w-full max-w-3xl flex-col gap-3 p-3 shadow-xl sm:p-4`}>
            <div>
              <h2 id="add-drivers-title" className="text-base font-semibold text-slate-950">Add drivers</h2>
              <p className="text-xs text-gray-500">
                Fill in each row, then Confirm. Rows without an FLS ID and name are ignored.
              </p>
            </div>
            {error && <p role="alert" className="text-xs text-rose-800">{error}</p>}

            <div className={`${panelClass} overflow-auto`}>
              <table className="w-full min-w-[36rem] border-separate border-spacing-0 text-xs">
                <thead className={`${tableHeadClass} sticky top-0 z-10`}>
                  <tr>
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
                          className={`${controlClass} w-full`}
                        />
                      </Td>
                      <Td>
                        <input
                          value={row.flsId}
                          onChange={(e) => updateRow(i, { flsId: e.target.value })}
                          placeholder="FLS000"
                          className={`${controlClass} w-full`}
                        />
                      </Td>
                      <Td>
                        <input
                          value={row.name}
                          onChange={(e) => updateRow(i, { name: e.target.value })}
                          placeholder="Firstname Lastname"
                          className={`${controlClass} w-full`}
                        />
                      </Td>
                      <Td>
                        <select
                          value={row.site}
                          onChange={(e) => updateRow(i, { site: e.target.value })}
                          className={`${controlClass} w-full`}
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
              className={`${buttonClass} self-start`}
            >
              + Add more
            </button>

            <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
              <button
                onClick={handleCancel}
                className={buttonClass}
              >
                Cancel
              </button>
              <button
                onClick={handleConfirm}
                disabled={saving}
                className={primaryButtonClass}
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
    <th scope="col" className={tableHeadingClass}>
      {children}
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="border-b border-[#e0e8f0] px-2.5 py-1.5">{children}</td>;
}
