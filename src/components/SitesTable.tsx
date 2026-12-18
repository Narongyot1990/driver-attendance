"use client";

import { useState, type FormEvent } from "react";
import { addSiteAction, updateSiteAction, removeSiteAction } from "@/app/sites/actions";
import MasterDataDialog from "./MasterDataDialog";
import { MasterDataTable, masterDataBadgeClass, masterDataCellClass, masterDataTableClass } from "./MasterDataLayout";
import { buttonClass, controlClass, labelClass, primaryButtonClass, tableHeadClass, tableHeadingClass, tableHoverClass, toolbarClass } from "./ui-styles";

type Site = { code: string; name: string };

export default function SitesTable({ sites, onChanged }: { sites: Site[]; onChanged: () => Promise<void> }) {
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<Site | "new" | null>(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const existing = editor && editor !== "new" ? editor : null;
  const term = search.trim().toLowerCase();
  const visible = sites.filter(({ code, name }) => `${code} ${name}`.toLowerCase().includes(term));

  function openEditor(site: Site | "new") {
    setFormError("");
    setEditor(site);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const code = existing?.code ?? String(fields.get("code") ?? "").trim().toUpperCase();
    const name = String(fields.get("name") ?? "").trim() || code;
    if (!code || (!existing && sites.some((site) => site.code === code))) {
      setFormError(code ? `Site "${code}" already exists.` : "Site code is required.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      if (!existing) await addSiteAction(code, name);
      else if (name !== existing.name) await updateSiteAction(code, name);
      await onChanged();
      setEditor(null);
    } catch {
      setFormError("Could not save the site. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(site: Site) {
    if (!window.confirm(`Remove ${site.name} (${site.code})?`)) return;
    setRemoving(site.code);
    setError("");
    try {
      await removeSiteAction(site.code);
      await onChanged();
    } catch {
      setError("Could not remove the site. Try again.");
    } finally {
      setRemoving(null);
    }
  }

  return (
    <>
      <div className={`${toolbarClass} flex shrink-0 flex-wrap items-end gap-2`}>
        <label className="min-w-36 grow">
          <span className={labelClass}>Site search</span>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
            placeholder="Site code or name" className={`${controlClass} w-full`} />
        </label>
        <button type="button" onClick={() => openEditor("new")} className={primaryButtonClass}>Add site</button>
      </div>
      {error && <p role="alert" className="shrink-0 text-xs text-rose-800">{error}</p>}
      <MasterDataTable label="Sites" visible={visible.length} total={sites.length}>
        <table className={`${masterDataTableClass} min-w-[28rem]`}>
          <colgroup><col className="w-28" /><col /><col className="w-36" /></colgroup>
          <thead className={`${tableHeadClass} sticky top-0 z-10`}>
            <tr>
              <th scope="col" className={tableHeadingClass}>Site code</th>
              <th scope="col" className={tableHeadingClass}>Site name</th>
              <th scope="col" className={`${tableHeadingClass} text-right`}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((site) => (
              <tr key={site.code} className={tableHoverClass}>
                <td className={masterDataCellClass}>
                  <span className={`${masterDataBadgeClass} bg-[#edf5fc] text-[#175484]`}>{site.code}</span>
                </td>
                <th scope="row" className={`${masterDataCellClass} text-left font-semibold`}><span className="block truncate" title={site.name}>{site.name}</span></th>
                <td className={masterDataCellClass}>
                  <div className="flex justify-end gap-1">
                    <button type="button" onClick={() => openEditor(site)} className={`${buttonClass} h-7`}>Edit</button>
                    <button type="button" onClick={() => void remove(site)} disabled={removing !== null}
                      className={`${buttonClass} h-7 text-rose-800 enabled:hover:bg-rose-50`}>{removing === site.code ? "Removing…" : "Remove"}</button>
                  </div>
                </td>
              </tr>
            ))}
            {!visible.length && <tr><td colSpan={3} className="px-3 py-8 text-center text-[#405b78]">{sites.length ? "No sites match your search." : "No sites yet."}</td></tr>}
          </tbody>
        </table>
      </MasterDataTable>
      {editor && (
        <MasterDataDialog title={existing ? `Edit site · ${existing.code}` : "Add site"} saving={saving} error={formError} onClose={() => setEditor(null)} onSubmit={save}>
          {!existing && <label><span className={labelClass}>Site code</span><input name="code" maxLength={8} className={`${controlClass} w-full uppercase`} required /></label>}
          <label><span className={labelClass}>Site name</span><input name="name" defaultValue={existing?.name} className={`${controlClass} w-full`} /></label>
        </MasterDataDialog>
      )}
    </>
  );
}
