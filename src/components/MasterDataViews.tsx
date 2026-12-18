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

type StatusFilter = "active" | "inactive" | "all";

export function SitesView() {
  const sites = usePageData(["sites"], listSites);
  const onChanged = useMasterDataChanged();
  return (
    <>
      <PullDataControl query={sites} />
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
  const isFetching = employees.isFetching || sites.isFetching;
  const query = {
    ...employees, isFetching, isError: employees.isError || sites.isError,
    async refetch(options?: Parameters<typeof employees.refetch>[0]) {
      const [result] = await Promise.all([employees.refetch(options), sites.refetch(options)]);
      return result;
    },
  };
  const resignedCount = employees.data?.filter((e) => !e.active).length ?? 0;
  const visible = employees.data?.filter((e) =>
    (status === "all" || (status === "active") === e.active) &&
    (!selectedSites.length || (e.site !== null && selectedSites.includes(e.site))));
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-wrap items-end gap-2">
          <PullDataControl query={query} />
          <div className="flex rounded-md border border-gray-300 bg-white p-0.5 text-sm">
            {([["active", "Active"], ["inactive", `Resigned (${resignedCount})`], ["all", "All"]] as const).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}
                className={`rounded px-2.5 py-1 font-semibold ${status === value ? "bg-gray-900 text-white" : "text-gray-600 hover:bg-gray-100"}`}>
                {label}
              </button>
            ))}
          </div>
          {sites.data && <OverviewMultiSelect label="Site" allLabel="All sites" options={sites.data} selected={selectedSites} onChange={setSelectedSites} />}
        </div>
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
