"use client";

import { listSites } from "@/app/sites/actions";
import { listEmployees } from "@/app/employees/actions";
import { usePageData, useMasterDataChanged } from "@/lib/page-data";
import AddEmployeesModal from "./AddEmployeesModal";
import EmployeesTable from "./EmployeesTable";
import PageLoading from "./PageLoading";
import PullDataControl from "./PullDataControl";
import SitesTable from "./SitesTable";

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
  const isFetching = employees.isFetching || sites.isFetching;
  const query = {
    ...employees, isFetching, isError: employees.isError || sites.isError,
    async refetch(options?: Parameters<typeof employees.refetch>[0]) {
      const [result] = await Promise.all([employees.refetch(options), sites.refetch(options)]);
      return result;
    },
  };
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PullDataControl query={query} />
        {sites.data && <AddEmployeesModal sites={sites.data} onChanged={() => onChanged("employees")} />}
      </div>
      {employees.data && sites.data ? <EmployeesTable employees={employees.data} sites={sites.data} onChanged={() => onChanged("employees")} /> :
        <MasterDataStatus pending={isFetching} />}
    </>
  );
}

function MasterDataStatus({ pending }: { pending: boolean }) {
  return pending ? <PageLoading label="Loading master data" /> :
    <p role="alert" className="text-sm text-slate-700">Data is unavailable. Try Pull data again.</p>;
}
