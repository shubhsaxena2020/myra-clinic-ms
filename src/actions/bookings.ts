"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingRequests } from "@/db/schema";
import { requirePerm, clientIp } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { formObject, toActionError, UserError, type ActionState } from "@/lib/action";
import { acceptBooking } from "@/server/bookings";

export async function acceptBookingAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("appointments.manage");
    const db = await getDb();
    const r = await acceptBooking(db, formObject(fd), user);
    await audit(db, { userId: user.id, userName: user.name, action: "booking_request.accept", entity: "booking_request", entityId: String(fd.get("id")), details: { appointmentId: r.appt.id }, ip: await clientIp() });
    revalidatePath("/bookings");
    revalidatePath("/appointments");
    return { ok: true, message: `Booked for ${r.appt.date}${r.appt.time ? " " + r.appt.time : ""}.` };
  } catch (e) {
    return toActionError(e);
  }
}

export async function declineBookingAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const user = await requirePerm("appointments.manage");
    const db = await getDb();
    const v = z.object({ id: z.string().uuid(), reason: z.string().trim().max(200).default("") }).parse(formObject(fd));
    const res = await db
      .update(bookingRequests)
      .set({ status: "declined", declineReason: v.reason || "Declined", handledBy: user.id, handledAt: new Date() })
      .where(and(eq(bookingRequests.id, v.id), eq(bookingRequests.status, "pending")))
      .returning();
    if (!res.length) throw new UserError("This request was already handled.");
    await audit(db, { userId: user.id, userName: user.name, action: "booking_request.decline", entity: "booking_request", entityId: v.id });
    revalidatePath("/bookings");
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}
