/**
 * Transparent no-show risk heuristic (not a trained model). Used only to prioritise reminder
 * calls/WhatsApp messages - never to deny or deprioritise care. Every factor is shown to staff.
 */
export type NoShowInput = {
  pastAppointments: number;
  pastNoShows: number;
  leadDays: number; // days between booking and the appointment
  visitType: string;
  source: string;
  hasWhatsapp: boolean;
  distanceKnownFar?: boolean;
};

export function noShowRisk(i: NoShowInput): { score: number; level: "low" | "medium" | "high"; factors: string[] } {
  let score = 8;
  const factors: string[] = ["Base rate 8%"];
  if (i.pastAppointments > 0) {
    const rate = i.pastNoShows / i.pastAppointments;
    const add = Math.round(rate * 45);
    if (add > 0) {
      score += add;
      factors.push(`Missed ${i.pastNoShows} of ${i.pastAppointments} past visits (+${add}%)`);
    }
  } else {
    score += 5;
    factors.push("No visit history (+5%)");
  }
  if (i.leadDays >= 14) {
    score += 12;
    factors.push(`Booked ${i.leadDays} days ahead (+12%)`);
  } else if (i.leadDays >= 7) {
    score += 6;
    factors.push(`Booked ${i.leadDays} days ahead (+6%)`);
  }
  if (i.visitType === "follow_up" || i.visitType === "review") {
    score += 6;
    factors.push("Routine follow-up/review (+6%)");
  }
  if (i.source === "phone" || i.source === "whatsapp") {
    score += 3;
    factors.push("Booked remotely (+3%)");
  }
  if (!i.hasWhatsapp) {
    score += 4;
    factors.push("No WhatsApp number for reminders (+4%)");
  }
  if (i.distanceKnownFar) {
    score += 5;
    factors.push("Lives outside the city (+5%)");
  }
  score = Math.min(95, score);
  const level = score >= 35 ? "high" : score >= 20 ? "medium" : "low";
  return { score, level, factors };
}
