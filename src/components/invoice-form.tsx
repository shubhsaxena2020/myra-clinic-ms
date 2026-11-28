"use client";

import { useActionState, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { createInvoiceAction } from "@/actions/billing";
import { Alert, Button, Field, Input, Select } from "./ui";
import { SubmitButton } from "./form";
import { PatientPicker } from "./patient-picker";
import type { ActionState } from "@/lib/action";

type Svc = { id: string; name: string; price: number; gstRate: number; category: string };
const r2 = (n: number) => Math.round(n * 100) / 100;
const inr = (n: number) => "₹" + r2(n).toLocaleString("en-IN");

export function InvoiceForm({
  services,
  initialLines,
  patient,
  appointmentId,
  doctorId,
  canOverridePrice,
  maxDiscountPct,
}: {
  services: Svc[];
  initialLines: { serviceId: string; qty: number }[];
  patient: { id: string; label: string } | null;
  appointmentId?: string;
  doctorId?: string;
  canOverridePrice: boolean;
  maxDiscountPct: number;
}) {
  const [lines, setLines] = useState(initialLines.length ? initialLines.map((l) => ({ ...l, price: "" })) : [{ serviceId: services[0]?.id ?? "", qty: 1, price: "" }]);
  const [discount, setDiscount] = useState(0);
  const [payNow, setPayNow] = useState<string>("");
  const [state, action] = useActionState(createInvoiceAction, {} as ActionState);
  const calc = useMemo(() => {
    let subtotal = 0;
    let tax = 0;
    for (const l of lines) {
      const s = services.find((x) => x.id === l.serviceId);
      if (!s) continue;
      const price = l.price !== "" && canOverridePrice ? Number(l.price) : s.price;
      const amt = price * l.qty;
      subtotal += amt;
      tax += (amt * s.gstRate) / 100;
    }
    const d = Math.min(discount, subtotal);
    const ratio = subtotal > 0 ? (subtotal - d) / subtotal : 0;
    return { subtotal: r2(subtotal), tax: r2(tax * ratio), total: r2(subtotal - d + tax * ratio), pct: subtotal ? (d / subtotal) * 100 : 0 };
  }, [lines, discount, services, canOverridePrice]);

  return (
    <form action={action} className="space-y-4">
      {appointmentId && <input type="hidden" name="appointmentId" value={appointmentId} />}
      {doctorId && <input type="hidden" name="doctorId" value={doctorId} />}
      <Field label="Patient">
        <PatientPicker initial={patient} />
      </Field>
      <div className="space-y-2">
        {lines.map((l, i) => {
          const s = services.find((x) => x.id === l.serviceId);
          return (
            <div key={i} className="grid grid-cols-12 items-end gap-2" data-testid="invoice-line">
              <Field label={i === 0 ? "Service" : ""} className="col-span-12 sm:col-span-6">
                <Select name="serviceId" value={l.serviceId} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, serviceId: e.target.value, price: "" } : x)))}>
                  {services.map((sv) => (
                    <option key={sv.id} value={sv.id}>
                      {sv.name} - ₹{sv.price}{sv.gstRate ? ` + ${sv.gstRate}% GST` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={i === 0 ? "Qty" : ""} className="col-span-3 sm:col-span-2">
                <Input name="qty" type="number" min={1} max={100} value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Math.max(1, Number(e.target.value) || 1) } : x)))} />
              </Field>
              <Field label={i === 0 ? "Rate" : ""} className="col-span-5 sm:col-span-3">
                <Input name="unitPrice" type="number" min={0} step="0.01" placeholder={String(s?.price ?? "")} value={l.price} readOnly={!canOverridePrice} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} aria-label="Rate override" />
              </Field>
              <div className="col-span-4 flex justify-end sm:col-span-1">
                <Button type="button" variant="ghost" size="sm" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="Remove line" disabled={lines.length === 1}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          );
        })}
        <Button type="button" variant="secondary" size="sm" onClick={() => setLines([...lines, { serviceId: services[0]?.id ?? "", qty: 1, price: "" }])}>
          + Add service
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={`Discount (₹) - your limit ${maxDiscountPct}%`}>
          <Input name="discount" type="number" min={0} step="1" value={discount || ""} onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))} />
        </Field>
        <Field label="Discount reason" className="sm:col-span-2">
          <Input name="discountReason" maxLength={200} required={discount > 0} placeholder="e.g. Senior citizen, staff family" />
        </Field>
      </div>
      <div className="rounded-md bg-slate-50 p-3 text-sm">
        <p className="flex justify-between"><span>Subtotal</span><span className="tabular">{inr(calc.subtotal)}</span></p>
        {discount > 0 && <p className="flex justify-between"><span>Discount ({calc.pct.toFixed(1)}%)</span><span className="tabular">-{inr(Math.min(discount, calc.subtotal))}</span></p>}
        {calc.tax > 0 && <p className="flex justify-between"><span>GST</span><span className="tabular">{inr(calc.tax)}</span></p>}
        <p className="flex justify-between border-t border-slate-200 pt-1 text-base font-semibold"><span>Total</span><span className="tabular" data-testid="invoice-total">{inr(calc.total)}</span></p>
        {calc.pct > maxDiscountPct && <p className="text-xs text-red-600">Discount exceeds your role limit.</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Collect now (₹)">
          <Input name="payNow" type="number" min={0} step="0.01" value={payNow} onChange={(e) => setPayNow(e.target.value)} placeholder="0" />
        </Field>
        <Field label="Mode">
          <Select name="payMode" defaultValue="cash">
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
            <option value="card">Card</option>
          </Select>
        </Field>
        <Field label="UPI/card ref">
          <Input name="payRef" maxLength={80} />
        </Field>
        <div className="flex items-end">
          <Button type="button" variant="secondary" className="w-full" onClick={() => setPayNow(String(calc.total))}>
            Full amount
          </Button>
        </div>
      </div>
      <Field label="Notes">
        <Input name="notes" maxLength={500} />
      </Field>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <SubmitButton size="lg" data-testid="create-invoice">Create invoice</SubmitButton>
    </form>
  );
}
