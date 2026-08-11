import { redirect } from 'next/navigation';
interface Props {
  params: Promise<{ id: string }>;
}
export default async function InvoiceDetailRedirect({ params }: Props) {
  const { id } = await params;
  redirect(`/sales/invoices/${id}`);
}
