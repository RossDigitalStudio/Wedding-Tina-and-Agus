import type { Guest, GuestGroup, GuestInvitation } from "./types";

type Event = GuestInvitation["event_type"];
type Rsvp = GuestInvitation["rsvp"];
export const eventSheets = {
  party: "Invitados Fiesta",
  civil: "Invitados Civil",
  church: "Invitados Iglesia",
} as const;
export const normalize = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("es");
const nameKey = (s: string) =>
  normalize(s)
    .replace(/^[´'’]*\s*\+(?:1\b)?\s*/, "")
    .trim();
export const capitalizeName = (s: string) =>
  s
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("es")
    .replace(/(^|[^\p{L}\p{M}])(\p{L})/gu, (_, sep: string, letter: string) => sep + letter.toLocaleUpperCase("es"));
export type ImportPerson = {
  key: string;
  full: string;
  first: string;
  last: string;
  id: string;
  category: string;
  side?: Guest["relationship_side"];
  events: Partial<Record<Event, Rsvp | null>>;
  warning?: string;
};

const sideLabels = { agustina: "Tina", agustin: "Agus", both: "Ambos" } as const;
const statuses = { pending: "Pendiente", confirmed: "Confirmado", declined: "No asiste" } as const;
function categoryKey(value: string) {
  return normalize(value)
    .replace(/\bamig(?:xs|uis|as|os)\b/g, "amigos")
    .replace(/\b(?:tinis|tini|agustina)\b/g, "tina")
    .replace(/\bagustin\b/g, "agus");
}
export function resolveCategory(category: string, existing: GuestGroup | undefined, groups: GuestGroup[]) {
  if (!category) return existing;
  const key = categoryKey(category);
  if (key === "madrina/padrino" && existing && /^(madrin|padrin)/.test(normalize(existing.name))) return existing;
  return groups.find((group) => categoryKey(group.name) === key);
}
export const categoryType = (name: string) =>
  /^familia\b/.test(categoryKey(name))
    ? "family"
    : /^amigos\b/.test(categoryKey(name))
      ? "friends"
      : /^pareja\b/.test(categoryKey(name))
        ? "couple"
        : "other";

export async function parseGuestWorkbook(buffer: ArrayBuffer): Promise<ImportPerson[]> {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const result = new Map<string, ImportPerson>();
  let recognized = 0;
  const sheets: [string, Event | null][] = [
    ...Object.entries(eventSheets).map(([event, sheet]) => [sheet, event as Event] as [string, Event]),
    ["Sin invitaciones", null],
  ];
  for (const [sheet, event] of sheets) {
    const source = workbook.worksheets.find((ws) => normalize(ws.name) === normalize(sheet));
    if (!source) continue;
    const columns = new Map<string, number>();
    let header = 0;
    const field = (row: ReturnType<typeof source.getRow>, col: number | undefined) => {
      if (!col) return "";
      const value = row.getCell(col).value;
      if (typeof value === "string" || typeof value === "number") return String(value).trim();
      if (value && typeof value === "object" && "richText" in value)
        return value.richText
          .map((x) => x.text)
          .join("")
          .trim();
      return "";
    };
    for (let i = 1; i <= Math.min(source.rowCount, 20); i++) {
      columns.clear();
      source.getRow(i).eachCell((cell, col) => columns.set(normalize(cell.text), col));
      if (columns.has("nombre completo") || columns.has("nombre")) {
        header = i;
        break;
      }
    }
    if (!header) throw new Error(`No encontramos la columna «Nombre Completo» o «Nombre» en ${source.name}.`);
    recognized++;
    const seen = new Set<string>();
    source.eachRow((row, number) => {
      if (number <= header) return;
      const get = (col: string) => field(row, columns.get(col));
      const first = get("nombre"),
        last = get("apellido");
      const full = get("nombre completo") || [first, last].filter(Boolean).join(" ");
      if (!full) return;
      const id = get("id invitado");
      const key = id ? `id:${id}` : `name:${nameKey(full)}`;
      if (seen.has(key)) {
        const conflicting = result.get(key);
        if (conflicting) conflicting.warning = "Nombre repetido en una misma hoja. Revisá las filas antes de importar.";
        return;
      }
      seen.add(key);
      const words = full.trim().replace(/\s+/g, " ").split(" ");
      const category = get("categoria");
      const sideText = normalize(get("lado"));
      const side = /^(tina|tini|tinis|agustina)$/.test(sideText)
        ? "agustina"
        : /^(agus|agustin)$/.test(sideText)
          ? "agustin"
          : sideText === "ambos"
            ? "both"
            : undefined;
      const person = result.get(key) ?? {
        key,
        full,
        id,
        category,
        side,
        first: capitalizeName(first || (words.length > 1 ? words.slice(0, -1).join(" ") : full)),
        last: capitalizeName(first ? last : words.length > 1 ? words.at(-1)! : ""),
        events: {},
      };
      person.category ||= category;
      person.side ||= side;
      if (event) {
        const status = normalize(get("confirmacion"));
        person.events[event] =
          (Object.entries(statuses).find(([, label]) => normalize(label) === status)?.[0] as Rsvp | undefined) ?? null;
      }
      if (!nameKey(full) || !/\p{L}/u.test(full)) person.warning = "La fila no tiene un nombre identificable.";
      result.set(key, person);
      if (result.size > 1000 || seen.size > 1000) throw new Error("El archivo supera el límite de 1.000 invitados.");
    });
  }
  if (!recognized) throw new Error("Buscá hojas llamadas Invitados Fiesta, Invitados Civil o Invitados Iglesia.");
  if (!result.size) throw new Error("Las hojas de invitados están vacías.");
  return [...result.values()];
}

export function matchGuest(person: ImportPerson, guests: Guest[]) {
  if (person.id) return guests.filter((guest) => guest.id === person.id);
  return guests.filter((guest) => nameKey(`${guest.first_name} ${guest.last_name}`) === nameKey(person.full));
}

export async function exportGuestWorkbook(guests: Guest[], groups: GuestGroup[], invitations: GuestInvitation[]) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const groupNames = new Map(groups.map((group) => [group.id, group.name]));
  const invited = new Map(
    invitations
      .filter((invitation) => invitation.invited)
      .map((invitation) => [`${invitation.guest_id}:${invitation.event_type}`, invitation]),
  );
  const sheets: [string, Event | null][] = [
    ...Object.entries(eventSheets).map(([event, sheet]) => [sheet, event as Event] as [string, Event]),
    ["Sin invitaciones", null],
  ];
  for (const [sheet, event] of sheets) {
    const ws = workbook.addWorksheet(sheet, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = [
      { header: "Nombre", width: 26 },
      { header: "Apellido", width: 26 },
      { header: "Categoría", width: 25 },
      { header: "Lado", width: 14 },
      { header: "Confirmación", width: 20 },
      { header: "ID invitado", width: 38, hidden: true },
    ];
    for (const guest of guests) {
      const invitation = event ? invited.get(`${guest.id}:${event}`) : undefined;
      if (event ? !invitation : Object.keys(eventSheets).some((key) => invited.has(`${guest.id}:${key}`))) continue;
      ws.addRow([
        capitalizeName(guest.first_name),
        capitalizeName(guest.last_name),
        groupNames.get(guest.group_id || "") || "",
        sideLabels[guest.relationship_side],
        invitation ? statuses[invitation.rsvp] : "",
        guest.id,
      ]);
    }
    ws.autoFilter = "A1:E1";
    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF48563A" } };
  }
  return workbook.xlsx.writeBuffer();
}
