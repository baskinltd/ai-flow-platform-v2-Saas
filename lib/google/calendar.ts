import { grantFor, refreshAccessToken } from "./oauth";

const CAL = "https://www.googleapis.com/calendar/v3";

export type Appointment = {
  summary: string;
  description?: string;
  startsAt: string;
  endsAt: string;
  attendeeEmail?: string;
  timeZone?: string;
};

/**
 * Writes straight into the owner's calendar using the refresh token captured
 * at sign in, so a booking needs no further interaction from them.
 */
export async function createEvent(ownerEmail: string, appointment: Appointment) {
  const grant = await grantFor(ownerEmail);
  if (!grant) throw new Error(`${ownerEmail} has not connected a Google calendar.`);

  const { access_token } = await refreshAccessToken(grant.refreshToken);

  const target = encodeURIComponent(grant.calendarId || "primary");
  const response = await fetch(
    `${CAL}/calendars/${target}/events?sendUpdates=all`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary: appointment.summary,
        description: appointment.description,
        start: { dateTime: appointment.startsAt, timeZone: appointment.timeZone ?? "UTC" },
        end: { dateTime: appointment.endsAt, timeZone: appointment.timeZone ?? "UTC" },
        attendees: appointment.attendeeEmail ? [{ email: appointment.attendeeEmail }] : undefined,
        reminders: {
          useDefault: false,
          overrides: [
            { method: "popup", minutes: 30 },
            { method: "popup", minutes: 10 },
            { method: "email", minutes: 60 },
          ],
        },
      }),
    },
  );

  const payload = await response.json();
  if (!response.ok) throw new Error(payload?.error?.message ?? "Google Calendar rejected the event.");
  return payload as { id: string; htmlLink: string };
}

export type CalendarChoice = { id: string; summary: string; primary?: boolean; accessRole: string };

/** The calendars this account can write to, for the confirmation screen. */
export async function listCalendars(ownerEmail: string) {
  const grant = await grantFor(ownerEmail);
  if (!grant) throw new Error("No Google account connected.");

  const { access_token } = await refreshAccessToken(grant.refreshToken);
  const response = await fetch(`${CAL}/users/me/calendarList?minAccessRole=writer`, {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    // calendar.events allows writing to the primary calendar even without calendarList scope.
    const msg = String(payload?.error?.message ?? "");
    if (response.status === 403 && /insufficient|scope|permission/i.test(msg)) {
      return {
        chosen: grant.calendarId ?? "primary",
        calendars: [
          {
            id: "primary",
            summary: `${ownerEmail} (Primary calendar)`,
            primary: true,
            accessRole: "owner",
          },
        ],
      };
    }
    throw new Error(msg || "Google would not list the calendars.");
  }

  const items = Array.isArray(payload.items) ? (payload.items as CalendarChoice[]) : [];
  if (!items.length) {
    return {
      chosen: grant.calendarId ?? "primary",
      calendars: [
        {
          id: "primary",
          summary: `${ownerEmail} (Primary calendar)`,
          primary: true,
          accessRole: "owner",
        },
      ],
    };
  }

  return {
    chosen: grant.calendarId ?? null,
    calendars: items.map((item) => ({
      id: item.id,
      summary: item.summary,
      primary: item.primary,
      accessRole: item.accessRole,
    })),
  };
}

export type BusyWindow = { start: number; end: number };

/**
 * Reads busy events from the owner's connected Google Calendar so Flo never
 * offers a time slot that conflicts with an existing appointment.
 * Uses the `calendar.events` endpoint (requires no additional OAuth scope).
 */
export async function listBusyWindows(
  ownerEmail: string,
  timeMinIso: string,
  timeMaxIso: string,
): Promise<BusyWindow[]> {
  if (!ownerEmail) return [];
  const grant = await grantFor(ownerEmail).catch(() => null);
  if (!grant) return [];

  try {
    const { access_token } = await refreshAccessToken(grant.refreshToken);
    const target = encodeURIComponent(grant.calendarId || "primary");
    const params = new URLSearchParams({
      timeMin: timeMinIso,
      timeMax: timeMaxIso,
      singleEvents: "true",
      maxResults: "250",
    });
    const response = await fetch(`${CAL}/calendars/${target}/events?${params}`, {
      headers: { Authorization: `Bearer ${access_token}` },
      signal: AbortSignal.timeout(6_000),
    });
    if (!response.ok) return [];
    const payload = (await response.json().catch(() => null)) as {
      items?: Array<{
        status?: string;
        transparency?: string;
        start?: { dateTime?: string; date?: string };
        end?: { dateTime?: string; date?: string };
      }>;
    } | null;

    const windows: BusyWindow[] = [];
    for (const ev of payload?.items ?? []) {
      if (ev.status === "cancelled" || ev.transparency === "transparent") continue;
      const startRaw = ev.start?.dateTime || (ev.start?.date ? `${ev.start.date}T00:00:00Z` : undefined);
      const endRaw = ev.end?.dateTime || (ev.end?.date ? `${ev.end.date}T23:59:59Z` : undefined);
      if (!startRaw || !endRaw) continue;
      const start = new Date(startRaw).getTime();
      const end = new Date(endRaw).getTime();
      if (!Number.isNaN(start) && !Number.isNaN(end) && end > start) {
        windows.push({ start, end });
      }
    }
    return windows;
  } catch {
    return [];
  }
}
