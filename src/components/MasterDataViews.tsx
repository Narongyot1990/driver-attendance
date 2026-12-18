"use client";

import { useState } from "react";
import { listSites } from "@/app/sites/actions";
import { listEmployees } from "@/app/employees/actions";
import { usePageData, useMasterDataChanged } from "@/lib/page-data";
import AddEmployeesModal from "./AddEmployeesModal";
import EmployeesTable from "./EmployeesTable";
import PageLoading from "./PageLoading";
import PullDataControl from "./PullDataControl";
import SitesTable from "./SitesTable";
import { OverviewMultiSelect } from "./DriverOverviewTable";
import { controlClass, labelClass, tabClass, tabGroupClass, toolbarClass } from "./ui-styles";

type StatusFilter = "active" | "inactive" | "all";

export function SitesView() {
  const sites = usePageData(["sites"], listSites);
  const onChanged = useMasterDataChanged();
  return (
    <>
      <div className="flex max-w-3xl justify-end"><PullDataControl query={sites} /></div>
      {sites.data ? <SitesTable sites={sites.data} onChanged={() => onChanged("sites")} /> : <MasterDataStatus pending={sites.isFetching} />}
    </>
  );
}

export function EmployeesView() {
  const employees = usePageData(["employees"], listEmployees);
  const sites = usePageData(["sites"], listSites);
  const onChanged = useMasterDataChanged();
  const [status, setStatus] = useState<StatusFilter>("active");
  const [selectedSites, setSelectedSites] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const isFetching = employees.isFetching || sites.isFetching;
  const query = {
    ...employees, isFetching, isError: employees.isError || sites.isError,
    async refetch(options?: Parameters<typeof employees.refetch>[0]) {
      const [result] = await Promise.all([employees.refetch(options), sites.refetch(options)]);
      return result;
    },
  };
  const resignedCount = employees.data?.filter((e) => !e.active).length ?? 0;
  const term = search.trim().toLowerCase();
  const visible = employees.data?.filter((e) =>
    (status === "all" || (status === "active") === e.active) &&
    `${e.name} ${e.id}`.toLowerCase().includes(term) &&
    (!selectedSites.length || (e.site !== null && selectedSites.includes(e.site))));
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
          <div className={tabGroupClass} aria-label="Employment status" role="group">
            {([["active", "Active"], ["inactive", `Resigned (${resignedCount})`], ["all", "All"]] as const).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}
                className={tabClass(status === value)}>
                {label}
              </button>
            ))}
          </div>
          <PullDataControl query={query} />
      </div>
      <div className={`${toolbarClass} flex flex-wrap items-end gap-2`}>
        {sites.data && <OverviewMultiSelect label="CPO" allLabel="All CPOs" options={sites.data} selected={selectedSites} onChange={setSelectedSites} alignStart />}
        <label className="min-w-40 flex-1">
          <span className={labelClass}>Driver search</span>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name / FLS ID" className={`${controlClass} w-full`} />
        </label>
        {sites.data && <AddEmployeesModal sites={sites.data} onChanged={() => onChanged("employees")} />}
      </div>
      {visible && sites.data ? <EmployeesTable employees={visible} sites={sites.data} onChanged={() => onChanged("employees")} /> :
        <MasterDataStatus pending={isFetching} />}
    </>
  );
}

function MasterDataStatus({ pending }: { pending: boolean }) {
  return pending ? <PageLoading label="Loading master data" /> :
    <p role="alert" className="text-sm text-slate-700">Data is unavailable. Try Pull data again.</p>;
}
