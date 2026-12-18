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
import { MasterDataLayout } from "./MasterDataLayout";
import { buttonClass, controlClass, labelClass, toolbarClass } from "./ui-styles";

type StatusFilter = "active" | "inactive" | "all";

export function SitesView() {
  const sites = usePageData(["sites"], listSites);
  const onChanged = useMasterDataChanged();
  return (
    <MasterDataLayout title="Sites" actions={<PullDataControl query={sites} />}>
      {sites.data ? <SitesTable sites={sites.data} onChanged={() => onChanged("sites")} /> : <MasterDataStatus pending={sites.isFetching} />}
    </MasterDataLayout>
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
  const term = search.trim().toLowerCase();
  const visible = employees.data?.filter((e) =>
    (status === "all" || (status === "active") === e.active) &&
    `${e.name} ${e.id}`.toLowerCase().includes(term) &&
    (!selectedSites.length || (e.site !== null && selectedSites.includes(e.site))));
  return (
    <MasterDataLayout title="Drivers" actions={<PullDataControl query={query} />}>
      <div className={`${toolbarClass} flex shrink-0 flex-wrap items-end gap-2`}>
        <label className="min-w-36 grow">
          <span className={labelClass}>Driver search</span>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name / FLS ID" className={`${controlClass} w-full`} />
        </label>
        {sites.data && <OverviewMultiSelect label="CPO" allLabel="All CPOs" options={sites.data} selected={selectedSites} onChange={setSelectedSites} alignStart />}
        <label>
          <span className={labelClass}>Employment status</span>
          <select className={controlClass} value={status} onChange={(event) => setStatus(event.target.value as StatusFilter)}>
            <option value="active">Active</option><option value="inactive">Resigned</option><option value="all">All statuses</option>
          </select>
        </label>
        <button type="button" className={buttonClass} disabled={!search && selectedSites.length === 0 && status === "active"}
          onClick={() => { setSearch(""); setSelectedSites([]); setStatus("active"); }}>Reset filters</button>
        {sites.data && <AddEmployeesModal sites={sites.data} onChanged={() => onChanged("employees")} />}
      </div>
      {visible && sites.data && employees.data ? <EmployeesTable employees={visible} total={employees.data.length} sites={sites.data} onChanged={() => onChanged("employees")} /> :
        <MasterDataStatus pending={isFetching} />}
    </MasterDataLayout>
  );
}

function MasterDataStatus({ pending }: { pending: boolean }) {
  return pending ? <PageLoading label="Loading master data" /> :
    <p role="alert" className="text-sm text-slate-700">Data is unavailable. Try Pull data again.</p>;
}
