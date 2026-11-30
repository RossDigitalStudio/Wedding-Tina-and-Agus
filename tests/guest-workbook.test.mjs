import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import {
  capitalizeName,
  exportGuestWorkbook,
  matchGuest,
  parseGuestWorkbook,
  resolveCategory,
} from "../lib/guest-workbook.ts";

async function workbook(sheets) {
  const xlsx = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) xlsx.addWorksheet(name).addRows(rows);
  return xlsx.xlsx.writeBuffer();
}

test("imports the supplied layout and merges Fiesta and Civil by normalized full name", async () => {
  const header = ["Nro", "Nombre Completo", null, "Categoría", null, "Lado", null, null, "Totales"];
  const buffer = await workbook({
    "Invitados Fiesta": [header, [1, "  MARÍA  pérez ", null, "Familia Agus", null, "Agus"]],
    "Invitados Civil": [
      header,
      [1, "maria PÉREZ", null, "Testigo", null, "Agus"],
      [2, "ANA josé", null, "", null, "Tina"],
    ],
    MESAS: [["Nombre Completo"], ["No se importa"]],
  });
  const rows = await parseGuestWorkbook(buffer);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].events, { party: null, civil: null });
  assert.equal(rows[0].first, "María");
  assert.equal(rows[0].last, "Pérez");
  assert.equal(rows[0].category, "Familia Agus");
  assert.equal(rows[0].side, "agustin");
  const guests = [
    { id: "a", first_name: "maria", last_name: "PEREZ" },
    { id: "b", first_name: "Maria", last_name: "Pérez" },
  ];
  assert.equal(matchGuest(rows[0], guests).length, 2);
  assert.equal(capitalizeName("  maría-josé   o’NEILL "), "María-José O’Neill");
});

test("same-sheet homonyms are flagged instead of silently importing them", async () => {
  const rows = await parseGuestWorkbook(
    await workbook({ "Invitados Civil": [["Nombre Completo"], ["Ana Pérez"], ["ANA PEREZ"]] }),
  );
  assert.equal(rows.length, 1);
  assert.match(rows[0].warning, /repetido/);
});

test("round trip preserves split names, IDs, event memberships and statuses", async () => {
  const guests = [
    { id: "a", first_name: "ana MARÍA", last_name: "de la cruz", relationship_side: "agustina", group_id: "g" },
    { id: "b", first_name: "leonardo", last_name: "lópez", relationship_side: "both" },
  ];
  const groups = [{ id: "g", name: "Familia Tinis" }];
  const invitations = [
    { guest_id: "a", event_type: "civil", invited: true, rsvp: "confirmed" },
    { guest_id: "a", event_type: "church", invited: true, rsvp: "declined" },
    { guest_id: "a", event_type: "party", invited: false, rsvp: "pending" },
  ];
  const rows = await parseGuestWorkbook(await exportGuestWorkbook(guests, groups, invitations));
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].events, { civil: "confirmed", church: "declined" });
  assert.deepEqual([rows[0].first, rows[0].last, rows[0].category], ["Ana María", "De La Cruz", "Familia Tinis"]);
  assert.equal(matchGuest(rows[0], guests)[0].id, "a");
  assert.deepEqual(rows.find((row) => row.id === "b").events, {});
  assert.equal(resolveCategory("Familia Tina", undefined, groups)?.id, "g");
});
