"use client";

import { Download, FileSpreadsheet, Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { createClient } from "@/lib/supabase/client";
import {
  capitalizeName,
  categoryType,
  eventSheets,
  exportGuestWorkbook,
  matchGuest,
  parseGuestWorkbook,
  resolveCategory,
  type ImportPerson,
} from "@/lib/guest-workbook";
import type { Guest, GuestGroup, GuestInvitation } from "@/lib/types";

type Props = {
  weddingId: string;
  guests: Guest[];
  groups: GuestGroup[];
  invitations: GuestInvitation[];
  disabled: boolean;
  onChanged: () => Promise<void>;
};
export function GuestExcel({ weddingId, guests, groups, invitations, disabled, onChanged }: Props) {
  const [rows, setRows] = useState<ImportPerson[] | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"read" | "write" | "export" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [reviewOnly, setReviewOnly] = useState(true);
  const planned = useMemo(
    () =>
      (rows || []).map((person) => {
        const matches = matchGuest(person, guests);
        const initial =
          person.warning ||
          matches.length > 1 ||
          (person.id && !matches.length) ||
          (!matches.length && (!person.last || /^[´'’]*\s*\+/.test(person.full)))
            ? "skip"
            : matches[0]?.id || "new";
        return { person, matches, choice: choices[person.key] ?? initial };
      }),
    [rows, guests, choices],
  );
  const repeated = new Set<string>();
  const assigned = new Set<string>();
  for (const { choice } of planned)
    if (choice !== "new" && choice !== "skip") {
      if (assigned.has(choice)) repeated.add(choice);
      assigned.add(choice);
    }
  const additions = planned.filter((row) => row.choice === "new").length;
  const updates = planned.filter((row) => row.choice !== "new" && row.choice !== "skip").length;
  const skipped = planned.length - updates - additions;

  async function read(file?: File) {
    if (!file || busy) return;
    setError("");
    setMessage("");
    if (!/\.xlsx$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
      setError("Elegí un archivo .xlsx de hasta 5 MB.");
      return;
    }
    setBusy("read");
    try {
      setRows(await parseGuestWorkbook(await file.arrayBuffer()));
      setChoices({});
      setReviewOnly(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No pudimos leer el Excel.");
    } finally {
      setBusy(null);
    }
  }

  async function download() {
    if (busy) return;
    setBusy("export");
    setError("");
    setMessage("");
    try {
      const buffer = await exportGuestWorkbook(guests, groups, invitations);
      const url = URL.createObjectURL(
        new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "Invitados-AyA.xlsx";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch {
      setError("No pudimos exportar la lista. Intentá nuevamente.");
    } finally {
      setBusy(null);
    }
  }

  async function apply() {
    if (busy || repeated.size || (!additions && !updates)) return;
    setBusy("write");
    setError("");
    setMessage("");
    const supabase = createClient();
    const failed: ImportPerson[] = [];
    const importedIds: Record<string, string> = {};
    let imported = 0;
    try {
      const [latestGuests, latestGroups, latestInvitations] = await Promise.all([
        supabase.from("guests").select("*").eq("wedding_id", weddingId),
        supabase.from("guest_groups").select("*").eq("wedding_id", weddingId),
        supabase.from("guest_invitations").select("*").eq("wedding_id", weddingId),
      ]);
      if (latestGuests.error || latestGroups.error || latestInvitations.error) throw new Error();
      const currentGuests = latestGuests.data as Guest[];
      const knownGroups = latestGroups.data as GuestGroup[];
      const knownInvites = new Map(
        (latestInvitations.data as GuestInvitation[]).map((invite) => [
          `${invite.guest_id}:${invite.event_type}`,
          invite,
        ]),
      );
      const guestsById = new Map(currentGuests.map((guest) => [guest.id, guest]));
      // Resolve groups serially so people in the same category never create separate groups in the same import.
      const pending = [];
      for (const { person, choice } of planned) {
        if (choice === "skip") continue;
        const guest = guestsById.get(choice);
        if (choice === "new" ? matchGuest({ ...person, id: "" }, currentGuests).length > 0 : !guest) {
          // Require a new preview if another session changed the matching records.
          failed.push(person);
          continue;
        }
        const previousGroup = knownGroups.find((group) => group.id === guest?.group_id);
        let group = resolveCategory(person.category, previousGroup, knownGroups);
        if (!group && person.category) {
          const result = await supabase
            .from("guest_groups")
            .insert({ wedding_id: weddingId, name: person.category, group_type: categoryType(person.category) })
            .select("*")
            .single();
          if (result.error || !result.data) {
            failed.push(person);
            continue;
          }
          const saved = result.data as GuestGroup;
          knownGroups.push(saved);
          group = saved;
        }
        pending.push({ person, guest, group });
      }
      for (let index = 0; index < pending.length; index += 5) {
        await Promise.all(
          pending.slice(index, index + 5).map(async ({ person, guest, group }) => {
            try {
              const useSheetName = !guest || person.id === guest.id;
              const payload = {
                first_name: capitalizeName(useSheetName ? person.first : guest!.first_name),
                last_name: capitalizeName(useSheetName ? person.last : guest!.last_name),
                ...(group ? { group_id: group.id } : {}),
                ...(person.side ? { relationship_side: person.side } : {}),
              };
              const result = guest
                ? await supabase
                    .from("guests")
                    .update(payload)
                    .eq("wedding_id", weddingId)
                    .eq("id", guest.id)
                    .select("id")
                    .single()
                : await supabase
                    .from("guests")
                    .insert({ ...payload, wedding_id: weddingId, relationship_side: person.side || "both" })
                    .select("id")
                    .single();
              if (result.error || !result.data) throw new Error();
              const id: string = result.data.id;
              importedIds[person.key] = id;
              for (const [event, status] of Object.entries(person.events)) {
                const previous = knownInvites.get(`${id}:${event}`);
                if (previous?.invited && (!status || status === previous.rsvp)) continue;
                const invitation = await supabase
                  .from("guest_invitations")
                  .upsert(
                    {
                      wedding_id: weddingId,
                      guest_id: id,
                      event_type: event,
                      invited: true,
                      rsvp: status || previous?.rsvp || "pending",
                    },
                    { onConflict: "guest_id,event_type", ignoreDuplicates: !previous && !status },
                  );
                if (invitation.error) throw invitation.error;
              }
              imported++;
            } catch {
              failed.push(person);
            }
          }),
        );
      }
      await onChanged();
      setMessage(`${imported} personas importadas · ${skipped} omitidas.`);
      if (failed.length) {
        setError(
          `Quedaron ${failed.length} personas sin completar. Revisá las coincidencias y volvé a aplicar solo estas filas.`,
        );
        setRows(failed);
        setChoices(importedIds);
        setReviewOnly(false);
      } else setRows(null);
    } catch {
      setError("No pudimos completar la importación. Actualizá la lista antes de reintentar.");
      await onChanged();
      setRows(null);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="min-w-0 rounded-2xl border border-[var(--line)] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <FileSpreadsheet size={18} className="text-[var(--moss)]" /> Lista en Excel
          </h2>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Importá Fiesta, Civil e Iglesia o descargá todos los invitados.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label
            className={`relative inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--line)] px-4 text-sm font-medium focus-within:ring-2 focus-within:ring-[var(--moss)] ${disabled || busy ? "opacity-50" : "cursor-pointer hover:bg-[var(--cream)]"}`}
          >
            {busy === "read" ? <Loader2 size={16} className="animate-spin" /> : <FileSpreadsheet size={16} />} Importar
            Excel
            <input
              type="file"
              aria-label="Importar Excel"
              className="absolute inset-0 w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
              accept=".xlsx"
              disabled={disabled || !!busy}
              onChange={(event) => {
                void read(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
          <Button
            variant="secondary"
            className="min-h-11"
            disabled={disabled || !!busy || !guests.length}
            onClick={() => void download()}
          >
            <Download size={16} /> Exportar Excel
          </Button>
        </div>
      </div>
      {!rows && error ? (
        <p role="alert" className="mt-3 text-sm text-[var(--burgundy)]">
          {error}
        </p>
      ) : null}
      {!rows && message ? (
        <p role="status" className="mt-3 text-sm text-[var(--moss-dark)]">
          {message}
        </p>
      ) : null}
      <Modal
        open={!!rows}
        onClose={() => {
          if (busy !== "write") setRows(null);
        }}
        title="Revisar importación"
        size="xl"
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--muted)]">
            Las filas nuevas crean invitados. Para un apodo o una variante del nombre, elegí a la persona que ya existe.
            Si alguien falta en el Excel, se conserva en la app. Las confirmaciones solo cambian si el Excel trae un
            estado explícito. Si hay categorías distintas entre hojas, se usa primero la de Fiesta.
          </p>
          <p className="text-sm font-semibold">
            {additions} nuevos · {updates} existentes · {skipped} omitidos
          </p>
          {error ? (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
              {error}
            </p>
          ) : null}
          {message ? (
            <p role="status" className="text-sm">
              {message}
            </p>
          ) : null}
          {repeated.size ? (
            <p role="alert" className="text-sm text-red-800">
              Hay dos filas asignadas al mismo invitado. Corregí la coincidencia u omití una de ellas.
            </p>
          ) : null}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={reviewOnly} onChange={(event) => setReviewOnly(event.target.checked)} /> Ver
            solo filas nuevas o para revisar
          </label>
          <div className="max-h-[42vh] space-y-2 overflow-y-auto pr-1">
            {planned
              .filter(
                ({ matches, person, choice }) =>
                  !reviewOnly || matches.length !== 1 || !!person.warning || choice === "skip" || repeated.has(choice),
              )
              .map(({ person, choice }) => (
                <div
                  key={person.key}
                  className="grid min-w-0 gap-2 rounded-xl bg-[var(--cream)] p-3 sm:grid-cols-2 sm:items-center"
                >
                  <div className="min-w-0 break-words">
                    <p className="text-sm font-semibold">{capitalizeName(person.full)}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {[
                        person.category,
                        ...Object.keys(person.events).map((event) =>
                          eventSheets[event as keyof typeof eventSheets].replace("Invitados ", ""),
                        ),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {person.warning ? <p className="text-xs text-[var(--burgundy)]">{person.warning}</p> : null}
                  </div>
                  <Select
                    className="min-w-0 w-full"
                    aria-label={`Acción para ${person.full}`}
                    value={choice}
                    disabled={!!busy || !!person.warning}
                    onChange={(event) => setChoices((current) => ({ ...current, [person.key]: event.target.value }))}
                  >
                    <option value="skip">Omitir</option>
                    <option value="new">Crear invitado</option>
                    {guests.map((guest) => (
                      <option key={guest.id} value={guest.id}>
                        {guest.first_name} {guest.last_name}
                        {guest.group_id ? ` · ${groups.find((group) => group.id === guest.group_id)?.name || ""}` : ""}
                      </option>
                    ))}
                  </Select>
                </div>
              ))}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" disabled={!!busy} onClick={() => setRows(null)}>
              Cerrar
            </Button>
            <Button disabled={!!busy || !!repeated.size || (!additions && !updates)} onClick={() => void apply()}>
              {busy === "write" ? (
                <>
                  <Loader2 size={16} className="animate-spin" /> Importando…
                </>
              ) : (
                "Aplicar importación"
              )}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
