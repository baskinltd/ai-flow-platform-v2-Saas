import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { listLeads, updateLead, captureLead, SOURCES, type Source, type LeadStatus } from "@/lib/leads/store";
import { isPlatformAdmin } from "@/lib/accounts/admin";
import { adoptPreviewRecords } from "@/lib/workspace/adopt";

function csvCell(v: string | undefined): string {
  const s = (v ?? "").replace(/\r?\n/g, " ").replace(/"/g, '""');
  return `"${s}"`;
}

export async function GET(request: Request) {
  const session = await getSession();
  const companyId = session?.companyId;
  if (!companyId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  if (isPlatformAdmin(session.email)) {
    await adoptPreviewRecords(companyId).catch(() => 0);
  }

  const leads = await listLeads(companyId);

  const url = new URL(request.url);
  if (url.searchParams.get("format") === "csv") {
    const header = ["Date", "Client Name", "Phone", "Email", "Topic / Service", "Source", "Status", "Notes / Chat History"];
    const rows = leads.map((lead) =>
      [
        csvCell(lead.createdAt),
        csvCell(lead.name),
        csvCell(lead.phone),
        csvCell(lead.email),
        csvCell(lead.topic || lead.message),
        csvCell(lead.source),
        csvCell(lead.status),
        csvCell(lead.history || lead.message),
      ].join(","),
    );
    // UTF-8 BOM ensures Microsoft Excel opens Cyrillic/Hebrew/world scripts cleanly.
    const csv = `\uFEFF${[header.join(","), ...rows].join("\r\n")}\r\n`;
    const filename = `aiflow-leads-${companyId}-${new Date().toISOString().slice(0, 10)}.csv`;
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  const counts = leads.reduce<Record<string, number>>((totals, lead) => {
    totals[lead.status] = (totals[lead.status] ?? 0) + 1;
    return totals;
  }, {});
  return NextResponse.json({ leads, counts, total: leads.length });
}

export async function POST(request: Request) {
  const session = await getSession();
  const body = (await request.json().catch(() => ({}))) as Record<string, string>;

  if (!body.email && !body.phone) {
    return NextResponse.json({ error: "A lead needs an email or a phone number." }, { status: 400 });
  }

  const source: Source = SOURCES.includes(body.source as Source) ? (body.source as Source) : "website";
  const { lead, isNew } = await captureLead({
    companyId: body.companyId || session?.companyId || "preview",
    email: body.email,
    phone: body.phone,
    name: body.name,
    topic: body.topic,
    message: body.message ?? body.topic ?? "",
    source,
  });

  return NextResponse.json({ lead, isNew }, { status: isNew ? 201 : 200 });
}

export async function PATCH(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as {
    id?: string;
    status?: LeadStatus;
    name?: string;
    phone?: string;
    email?: string;
    topic?: string;
    message?: string;
    history?: string;
  };
  if (!body.id) return NextResponse.json({ error: "Need a lead id." }, { status: 400 });

  const lead = await updateLead(body.id, {
    status: body.status,
    name: body.name,
    phone: body.phone,
    email: body.email,
    topic: body.topic,
    message: body.message,
    history: body.history,
  });
  if (!lead) return NextResponse.json({ error: "No such lead." }, { status: 404 });
  return NextResponse.json({ lead });
}
