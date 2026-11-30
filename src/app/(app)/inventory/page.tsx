import { asc } from "drizzle-orm";
import { requirePage } from "@/lib/auth";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { can } from "@/lib/permissions";
import { daysBetween, fmtDate, todayIST } from "@/lib/time";
import { fmtINR } from "@/lib/format";
import { addBatchAction, addItemAction, dispenseAction } from "@/actions/inventory";
import { Badge, Card, CardBody, CardHeader, Field, Input, PageHeader, Select, Table, Td, Th } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/form";

export const metadata = { title: "Inventory" };

export default async function InventoryPage() {
  const user = await requirePage("inventory.view");
  const db = await getDb();
  const today = todayIST();
  const items = await db.select().from(s.inventoryItems).orderBy(asc(s.inventoryItems.kind), asc(s.inventoryItems.name));
  const batches = await db.select().from(s.inventoryBatches).orderBy(asc(s.inventoryBatches.expiry));
  const manage = can(user.role, "inventory.manage");
  const stockValue = batches.reduce((a, b) => a + b.qty * b.costPrice, 0);
  return (
    <div className="space-y-4">
      <PageHeader title="Pharmacy, implants & consumables" subtitle={`Stock value at cost: ${fmtINR(stockValue)} · FEFO dispensing · expiry alerts at 30/60/90 days`} />
      <Card>
        <Table>
          <thead>
            <tr><Th>Item</Th><Th>Type</Th><Th className="text-right">In stock</Th><Th>Batches (expiry)</Th><Th>Alerts</Th>{manage && <Th>Dispense / use</Th>}</tr>
          </thead>
          <tbody>
            {items.map((it) => {
              const bs = batches.filter((b) => b.itemId === it.id && b.qty > 0);
              const usable = bs.filter((b) => !b.expiry || b.expiry > today);
              const qty = usable.reduce((a, b) => a + b.qty, 0);
              const soon = bs.filter((b) => b.expiry && daysBetween(today, b.expiry) <= 90);
              return (
                <tr key={it.id}>
                  <Td><span className="font-medium">{it.name}</span> <span className="text-xs text-slate-500">{it.sku}</span></Td>
                  <Td><Badge color={it.kind === "implant" ? "violet" : it.kind === "drug" ? "blue" : "slate"}>{it.kind}</Badge></Td>
                  <Td className="text-right tabular">{qty} {it.unit}</Td>
                  <Td className="text-xs">{bs.map((b) => `${b.batchNo}: ${b.qty}${b.expiry ? ` (exp ${fmtDate(b.expiry)})` : ""}`).join("; ") || "—"}</Td>
                  <Td className="space-x-1">
                    {qty <= it.reorderLevel && <Badge color="red">Reorder (≤{it.reorderLevel})</Badge>}
                    {soon.map((b) => {
                      const d = daysBetween(today, b.expiry!);
                      return <Badge key={b.id} color={d <= 0 ? "red" : d <= 30 ? "red" : d <= 60 ? "amber" : "slate"}>{d <= 0 ? `${b.batchNo} expired` : `${b.batchNo} exp in ${d}d`}</Badge>;
                    })}
                  </Td>
                  {manage && (
                    <Td>
                      <ActionForm action={dispenseAction} className="flex gap-1">
                        <input type="hidden" name="itemId" value={it.id} />
                        <Input name="qty" type="number" min={1} defaultValue={1} className="h-8 w-16" aria-label={`Quantity of ${it.name}`} />
                        <SubmitButton size="sm" variant="secondary">Use</SubmitButton>
                      </ActionForm>
                    </Td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>
      {manage && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader title="Receive stock (GRN)" />
            <CardBody>
              <ActionForm action={addBatchAction} className="grid grid-cols-2 gap-2" resetOnSuccess>
                <Field label="Item" className="col-span-2"><Select name="itemId">{items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Select></Field>
                <Field label="Batch / lot"><Input name="batchNo" required maxLength={40} /></Field>
                <Field label="Expiry"><Input name="expiry" type="date" /></Field>
                <Field label="Quantity"><Input name="qty" type="number" min={1} required /></Field>
                <Field label="Cost price ₹"><Input name="costPrice" type="number" min={0} step="0.01" /></Field>
                <SubmitButton className="col-span-2">Receive</SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="New item" />
            <CardBody>
              <ActionForm action={addItemAction} className="grid grid-cols-2 gap-2" resetOnSuccess>
                <Field label="Name" className="col-span-2"><Input name="name" required maxLength={120} /></Field>
                <Field label="Type"><Select name="kind"><option value="drug">Drug</option><option value="consumable">Consumable</option><option value="implant">Implant</option></Select></Field>
                <Field label="SKU"><Input name="sku" maxLength={40} /></Field>
                <Field label="Unit"><Input name="unit" defaultValue="unit" maxLength={20} /></Field>
                <Field label="Reorder level"><Input name="reorderLevel" type="number" min={0} defaultValue={5} /></Field>
                <Field label="MRP ₹"><Input name="mrp" type="number" min={0} step="0.01" defaultValue={0} /></Field>
                <SubmitButton className="col-span-2">Add item</SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
