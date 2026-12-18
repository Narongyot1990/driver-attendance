"use client";

import { buttonClass, controlClass, labelClass, panelClass, primaryButtonClass, tableHeadClass, tableHeadingClass, tableHoverClass, toolbarClass } from "./ui-styles";

import { useState } from "react";
import { addSiteAction, updateSiteAction, removeSiteAction } from "@/app/sites/actions";

type Site = { code: string; name: string };

export default function SitesTable({ sites, onChanged }: { sites: Site[]; onChanged: () => Promise<void> }) {
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [error, setError] = useState("");

  async function handleAdd() {
    const code = newCode.trim().toUpperCase();
    if (!code) {
      setError("Site code is required.");
      return;
    }
    if (sites.some((s) => s.code === code)) {
      setError(`Site "${code}" already exists.`);
      return;
    }
    await addSiteAction(code, newName.trim() || code);
    setNewCode("");
    setNewName("");
    setError("");
    await onChanged();
  }

  async function handleUpdate(code: string, name: string) {
    await updateSiteAction(code, name);
    await onChanged();
  }

  async function handleRemove(code: string) {
    await removeSiteAction(code);
    await onChanged();
  }

  return (
    <div className="flex w-full max-w-3xl flex-col gap-3">
      <div className={`${toolbarClass} flex flex-wrap items-end gap-2`}>
        <label className="min-w-0">
          <span className={labelClass}>Site code</span>
          <input
            value={newCode}
            onChange={(e) => setNewCode(e.target.value)}
            placeholder="e.g. NKS"
            maxLength={8}
            className={`${controlClass} w-24 max-w-full`}
          />
        </label>
        <label className="min-w-0">
          <span className={labelClass}>Site name</span>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Nakhon Sawan"
            className={`${controlClass} w-48 max-w-full`}
          />
        </label>
        <button
          onClick={handleAdd}
          className={primaryButtonClass}
        >
          + Add site
        </button>
      </div>
      {error && <div className="text-xs font-semibold text-red-600">{error}</div>}

      <div className={`${panelClass} max-h-[min(70dvh,38rem)] overflow-auto`}>
        <table className="w-full border-separate border-spacing-0 text-xs">
          <thead className={`${tableHeadClass} sticky top-0 z-10`}>
            <tr>
              <Th>Code</Th>
              <Th>Name</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {sites.map((s) => (
              <tr key={s.code} className={tableHoverClass}>
                <Td>
                  <span className="rounded-md bg-gray-100 px-2 py-1 text-xs font-bold text-gray-700">{s.code}</span>
                </Td>
                <Td>
                  <input
                    defaultValue={s.name}
                    onBlur={(e) => handleUpdate(s.code, e.target.value.trim() || s.code)}
                    aria-label={`Name of site ${s.code}`}
                    className={`${controlClass} w-full max-w-xs`}
                  />
                </Td>
                <Td>
                  <button
                    onClick={() => handleRemove(s.code)}
                    className={`${buttonClass} text-rose-800 enabled:hover:bg-rose-50`}
                  >
                    Remove
                  </button>
                </Td>
              </tr>
            ))}
            {sites.length === 0 && (
              <tr>
                <td colSpan={3} className="px-3.5 py-10 text-center text-sm text-gray-400">
                  No sites yet &mdash; add one above.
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
    <th scope="col" className={tableHeadingClass}>
      {children}
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="border-b border-[#e0e8f0] px-2.5 py-2 align-middle">{children}</td>;
}
