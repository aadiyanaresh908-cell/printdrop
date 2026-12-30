import { JobStatusView } from "@/components/customer/job-status-view";

export default async function CustomerJobStatusPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { id } = await params;
  const { token } = await searchParams;
  return <JobStatusView jobId={id} token={token ?? ""} />;
}
