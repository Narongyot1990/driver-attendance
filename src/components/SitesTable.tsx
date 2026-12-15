"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { addSiteAction, updateSiteAction, removeSiteAction } from "@/app/sites/actions";

type Site = { code: string; name: string };

export default function SitesTable({ sites }: { sites: Site[] }) {
  const router = useRouter();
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
    router.refresh();
  }

  async function handleUpdate(code: string, name: string) {
    await updateSiteAction(code, name);
    router.refresh();
  }

  async function handleRemove(code: string) {
    await removeSiteAction(code);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-gray-200 bg-white p-4">
        <label className="flex flex-col gap-1 text-xs font-semibold text-gray-500">
          Site code
          <input
            value={newCode}
            onChange={(e) => setNewCode(e.target.value)}
            placeholder="e.g. NKS"
            maxLength={8}
            className="w-32 rounded-md border border-gray-300 px-2.5 py-1.5 text-sm font-normal text-gray-900"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-gray-500">
          Site name
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Nakhon Sawan"
            className="w-56 rounded-md border border-gray-300 px-2.5 py-1.5 text-sm font-normal text-gray-900"
          />
        </label>
        <button
          onClick={handleAdd}
          className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-800"
        >
          + Add site
        </button>
      </div>
      {error && <div className="text-xs font-semibold text-red-600">{error}</div>}

      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-gray-50">
              <Th>Code</Th>
              <Th>Name</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {sites.map((s) => (
              <tr key={s.code} className="border-t border-gray-100">
                <Td>
                  <span className="rounded-md bg-gray-100 px-2 py-1 text-xs font-bold text-gray-700">{s.code}</span>
                </Td>
                <Td>
                  <input
                    defaultValue={s.name}
                    onBlur={(e) => handleUpdate(s.code, e.target.value.trim() || s.code)}
                    className="w-full max-w-xs rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                  />
                </Td>
                <Td>
                  <button
                    onClick={() => handleRemove(s.code)}
                    className="rounded-md px-2.5 py-1 text-xs font-semibold text-gray-400 hover:bg-red-50 hover:text-red-600"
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
    <th className="whitespace-nowrap px-3.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400">
      {children}
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-3.5 py-2.5 align-middle">{children}</td>;
}
