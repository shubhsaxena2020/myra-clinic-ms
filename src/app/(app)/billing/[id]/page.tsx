import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { can } from "@/lib/permissions";
import { getAllSettings } from "@/lib/settings";
import { fmtDate, fmtDateTime } from "@/lib/time";
import { fillTemplate, fmtINR, waLink } from "@/lib/format";
import { cancelInvoiceAction, paymentAction, refundAction } from "@/actions/billing";
import { Badge, Card, CardBody, CardHeader, Field, Input, LinkButton, PageHeader, Select, Table, Td, Th } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/form";

export const metadata = { title: "Invoice" };

export default async function InvoicePage(props: PageProps<"/billing/[id]">) {
  const user = await requirePage("billing.view");
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = await getDb();
  const inv = await db.query.invoices.findFirst({ where: eq(s.invoices.id, id) });
  if (!inv) notFound();
  const [p, items, pays, settings] = await Promise.all([
    db.query.patients.findFirst({ where: eq(s.patients.id, inv.patientId) }),
    db.select().from(s.invoiceItems).where(eq(s.invoiceItems.invoiceId, id)),
    db.select().from(s.payments).where(eq(s.payments.invoiceId, id)).orderBy(asc(s.payments.createdAt)),
    getAllSettings(db),
  ]);
  if (!p) notFound();
  const net = inv.paid - inv.refunded;
  const due = Math.max(0, Math.round((inv.total - net) * 100) / 100);
  const msg = fillTemplate(settings.whatsapp.dues.text, { name: p.name, amount: fmtINR(due), clinic: settings.clinic.name, invoice: inv.invoiceNo });
  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader
        title={<span data-testid="invoice-no">{inv.invoiceNo}</span>}
        subtitle={<span>{fmtDate(inv.date)} · <Link prefetch={false} href={`/patients/${p.id}`} className="underline">{p.name} ({p.uhid})</Link></span>}
        actions={
          <>
            <LinkButton href={`/print/invoice/${inv.id}`} target="_blank" variant="secondary">Print receipt</LinkButton>
            {due > 0 && <a className="inline-flex h-9 items-center rounded-md border border-emerald-300 bg-white px-3 text-sm text-emerald-700" target="_blank" rel="noopener noreferrer" href={waLink(p.whatsapp || p.phone, msg)}>WhatsApp dues</a>}
          </>
        }
      />
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="md:col-span-2">
          <CardHeader title="Items" action={<Badge color={inv.status === "paid" ? "green" : inv.status === "partial" ? "amber" : inv.status === "cancelled" ? "slate" : inv.status === "refunded" ? "violet" : "red"} data-testid="invoice-status">{inv.status}</Badge>} />
          <Table>
            <thead>
              <tr>
                <Th>Service</Th>
                <Th className="text-right">Qty</Th>
                <Th className="text-right">Rate</Th>
                <Th className="text-right">GST</Th>
                <Th className="text-right">Amount</Th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id}>
                  <Td>{i.description}</Td>
                  <Td className="text-right">{i.qty}</Td>
                  <Td className="text-right tabular">{fmtINR(i.unitPrice)}</Td>
                  <Td className="text-right">{i.gstRate ? `${i.gstRate}%` : "Exempt"}</Td>
                  <Td className="text-right tabular">{fmtINR(i.amount)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <CardBody className="space-y-0.5 text-sm">
            <p className="flex justify-between"><span>Subtotal</span><span className="tabular">{fmtINR(inv.subtotal)}</span></p>
            {inv.discount > 0 && <p className="flex justify-between"><span>Discount · {inv.discountReason}</span><span className="tabular">-{fmtINR(inv.discount)}</span></p>}
            {inv.taxTotal > 0 && <p className="flex justify-between"><span>GST</span><span className="tabular">{fmtINR(inv.taxTotal)}</span></p>}
            <p className="flex justify-between font-semibold"><span>Total</span><span className="tabular">{fmtINR(inv.total)}</span></p>
            <p className="flex justify-between"><span>Paid</span><span className="tabular">{fmtINR(inv.paid)}</span></p>
            {inv.refunded > 0 && <p className="flex justify-between"><span>Refunded</span><span className="tabular">-{fmtINR(inv.refunded)}</span></p>}
            <p className="flex justify-between text-base font-semibold"><span>Balance due</span><span className="tabular" data-testid="balance-due">{fmtINR(due)}</span></p>
          </CardBody>
        </Card>
        <div className="space-y-4">
          {due > 0 && inv.status !== "cancelled" && can(user.role, "billing.create") && (
            <Card>
              <CardHeader title="Collect payment" />
              <CardBody>
                <ActionForm action={paymentAction} className="space-y-2">
                  <input type="hidden" name="invoiceId" value={inv.id} />
                  <Field label="Amount (₹)">
                    <Input name="amount" type="number" min={1} step="0.01" max={due} defaultValue={due} required />
                  </Field>
                  <Field label="Mode">
                    <Select name="mode">
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="card">Card</option>
                    </Select>
                  </Field>
                  <Field label="Reference (UPI txn / card)">
                    <Input name="reference" maxLength={80} />
                  </Field>
                  <SubmitButton className="w-full" data-testid="collect">Save payment</SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          )}
          {net > 0 && can(user.role, "billing.refund") && (
            <Card>
              <CardHeader title="Refund" />
              <CardBody>
                <ActionForm action={refundAction} className="space-y-2">
                  <input type="hidden" name="invoiceId" value={inv.id} />
                  <Field label="Amount (₹)">
                    <Input name="amount" type="number" min={1} step="0.01" max={net} required />
                  </Field>
                  <Field label="Mode">
                    <Select name="mode">
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="card">Card</option>
                    </Select>
                  </Field>
                  <Field label="Reason">
                    <Input name="reason" required minLength={3} maxLength={200} />
                  </Field>
                  <SubmitButton variant="warning" className="w-full">Record refund</SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          )}
          {net <= 0 && inv.status !== "cancelled" && can(user.role, "billing.refund") && (
            <Card>
              <CardHeader title="Cancel invoice" />
              <CardBody>
                <ActionForm action={cancelInvoiceAction} className="space-y-2">
                  <input type="hidden" name="id" value={inv.id} />
                  <Input name="reason" placeholder="Reason" required minLength={3} maxLength={200} aria-label="Cancel reason" />
                  <SubmitButton variant="danger" className="w-full">Cancel invoice</SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          )}
        </div>
      </div>
      <Card>
        <CardHeader title="Receipts" />
        {pays.length === 0 ? (
          <p className="px-4 py-3 text-sm text-slate-500">No payments yet.</p>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Receipt</Th>
                <Th>When (IST)</Th>
                <Th>Type</Th>
                <Th>Mode</Th>
                <Th className="text-right">Amount</Th>
              </tr>
            </thead>
            <tbody>
              {pays.map((x) => (
                <tr key={x.id}>
                  <Td className="font-mono text-xs">{x.receiptNo}</Td>
                  <Td>{fmtDateTime(x.createdAt)}</Td>
                  <Td>{x.kind === "refund" ? <Badge color="violet">Refund</Badge> : "Payment"}</Td>
                  <Td>{x.mode.toUpperCase()}</Td>
                  <Td className="text-right tabular">{fmtINR(x.amount)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
