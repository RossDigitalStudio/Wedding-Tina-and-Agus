"use client";

import Link from "next/link";
import { GripVertical, Crown, Armchair, ArrowRightLeft, Baby, CheckCircle2, Loader2, Pencil, Plus, TableProperties, Trash2, UserPlus, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageHeader } from "@/components/planner/page-header";
import { useWedding } from "@/components/planner/wedding-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { StatusBadge } from "@/components/ui/status-badge";
import { createClient } from "@/lib/supabase/client";
import { DEFAULT_GROUP_ORDER, sortGuests } from "@/lib/guest-order";
import type { Guest, GuestGroup, GuestInvitation, SeatingTable, TableAssignment } from "@/lib/types";

type TableCaptain = { table_id: string; guest_id: string };

const blankTable = { name: "", capacity: "10", shape: "round", notes: "" };
const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export default function TablesPage() {
  const { wedding } = useWedding();
  const [tables, setTables] = useState<SeatingTable[]>([]);
  const [assignments, setAssignments] = useState<TableAssignment[]>([]);
  const [captains, setCaptains] = useState<TableCaptain[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [groups, setGroups] = useState<GuestGroup[]>([]);
  const [invitations, setInvitations] = useState<GuestInvitation[]>([]);
  const [tableModal, setTableModal] = useState(false);
  const [placementOpen, setPlacementOpen] = useState(false);
  const [editing, setEditing] = useState<SeatingTable | null>(null);
  const [draft, setDraft] = useState(blankTable);
  const [selectedGuest, setSelectedGuest] = useState("");
  const [selectedTable, setSelectedTable] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [tableFilter, setTableFilter] = useState("all");
  const [guestQuery, setGuestQuery] = useState("");
  const [confirmedOnly, setConfirmedOnly] = useState(false);
  const [placementQuery, setPlacementQuery] = useState("");
  const [draggedId, setDraggedId] = useState("");
  const [dropTable, setDropTable] = useState("");
  const [boardError, setBoardError] = useState("");
  const placementLock = useRef(false);
  const dragIdRef = useRef("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const results = await Promise.all([
        supabase.from("seating_tables").select("*").eq("wedding_id", wedding.id).order("sort_order").order("name"),
        supabase.from("table_assignments").select("*").eq("wedding_id", wedding.id),
        supabase.from("guests").select("*").eq("wedding_id", wedding.id).order("last_name").order("first_name"),
        supabase.from("guest_invitations").select("*").eq("wedding_id", wedding.id).eq("event_type", "party"),
        supabase.from("guest_groups").select("*").eq("wedding_id", wedding.id).order("name"),
        supabase.from("table_captains").select("table_id,guest_id").eq("wedding_id", wedding.id),
      ]);
      if (results.some((result) => result.error)) throw new Error("load");
      setTables((results[0].data || []) as SeatingTable[]); setAssignments((results[1].data || []) as TableAssignment[]); setGuests((results[2].data || []) as Guest[]); setInvitations((results[3].data || []) as GuestInvitation[]); setGroups((results[4].data || []) as GuestGroup[]); setCaptains((results[5].data || []) as TableCaptain[]); setError("");
    } catch { setError("No pudimos actualizar las mesas. Intentá nuevamente."); }
    finally { setLoading(false); }
  }, [wedding.id]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const guestById = useMemo(() => new Map(guests.map((guest) => [guest.id, guest])), [guests]);
  const tableById = useMemo(() => new Map(tables.map((table) => [table.id, table])), [tables]);
  const groupsById = useMemo(() => new Map(groups.map(group => [group.id, group])), [groups]);
  const groupById = useMemo(() => new Map(groups.map((group) => [group.id, group.name])), [groups]);
  const invitationByGuest = useMemo(() => new Map(invitations.map((invitation) => [invitation.guest_id, invitation])), [invitations]);
  const captainByTable = useMemo(() => new Map(captains.map(captain => [captain.table_id, captain.guest_id])), [captains]);
  const assignmentByGuest = useMemo(() => new Map(assignments.map((assignment) => [assignment.guest_id, assignment])), [assignments]);
  const partyGuests = guests.filter((guest) => { const invitation = invitationByGuest.get(guest.id); return invitation?.invited && invitation.rsvp !== "declined"; });
  const unassigned = partyGuests.filter((guest) => !assignmentByGuest.has(guest.id));
  const confirmedGuests = partyGuests.filter((guest) => invitationByGuest.get(guest.id)?.rsvp === "confirmed");
  const needsReview = assignments.filter((assignment) => { const invitation = invitationByGuest.get(assignment.guest_id); return !invitation?.invited || invitation.rsvp === "declined"; });
  const totalCapacity = tables.reduce((sum, table) => sum + table.capacity, 0);
  const seatedPartyGuests = partyGuests.length - unassigned.length;
  const progress = partyGuests.length ? Math.round(seatedPartyGuests / partyGuests.length * 100) : 0;
  const name = (guest: Guest) => `${guest.first_name} ${guest.last_name}`;
  const occupancy = (tableId: string) => assignments.filter((assignment) => assignment.table_id === tableId).length;
  const matchesGuest = (guest: Guest, text: string) => normalize(`${name(guest)} ${groupById.get(guest.group_id || "") || ""}`).includes(normalize(text));
  const availableGuests = partyGuests.filter((guest) => (!confirmedOnly || invitationByGuest.get(guest.id)?.rsvp === "confirmed" || guest.id === selectedGuest) && (matchesGuest(guest, placementQuery) || guest.id === selectedGuest));
  const filteredUnassigned = unassigned.filter((guest) => matchesGuest(guest, guestQuery) && (!confirmedOnly || invitationByGuest.get(guest.id)?.rsvp === "confirmed"));
  function groupGuestsByCategory(list: Guest[]) {
    const sections = new Map<string, { label: string; guests: Guest[] }>();
    for (const guest of sortGuests(list, groupsById, "group_type", DEFAULT_GROUP_ORDER)) {
      const group = groupsById.get(guest.group_id || "");
      const key = group?.id || "none";
      const section = sections.get(key);
      if (section) section.guests.push(guest);
      else sections.set(key, { label: group?.name || "Sin categoría", guests: [guest] });
    }
    return Array.from(sections, ([id, section]) => ({ id, ...section }));
  }
  const unassignedSections = groupGuestsByCategory(filteredUnassigned);
  const availableSections = groupGuestsByCategory(availableGuests);
  const visibleTables = tables.filter((table) => (tableFilter === "all" || tableFilter === "free" && occupancy(table.id) < table.capacity || tableFilter === "full" && occupancy(table.id) >= table.capacity) && normalize(`${table.name} ${table.notes || ""} ${assignments.filter((assignment) => assignment.table_id === table.id).map((assignment) => { const guest = guestById.get(assignment.guest_id); return guest ? name(guest) : ""; }).join(" ")}`).includes(normalize(query)));

  function openNew() { setFormError(""); setEditing(null); setDraft(blankTable); setTableModal(true); }
  function openEdit(table: SeatingTable) { setFormError(""); setEditing(table); setDraft({ name: table.name, capacity: String(table.capacity), shape: table.shape, notes: table.notes || "" }); setTableModal(true); }
  function openPlacement(tableId = "", guestId = "") { setFormError(""); setSelectedGuest(guestId); setSelectedTable(tableId); setPlacementQuery(""); setPlacementOpen(true); }

  async function saveTable(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setFormError("");
    const capacity = Number(draft.capacity);
    if (!draft.name.trim()) { setFormError("Escribí un nombre para la mesa."); return; }
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 30) { setFormError("La capacidad debe ser un número entero entre 1 y 30."); return; }
    setSaving(true);
    try {
      const supabase = createClient();
      if (editing) {
        const current = await supabase.from("table_assignments").select("id").eq("wedding_id", wedding.id).eq("table_id", editing.id);
        if (current.error) throw current.error;
        if ((current.data || []).length > capacity) { setFormError(`Esta mesa ya tiene ${current.data!.length} personas. Mové o quitá invitados antes de reducir la capacidad.`); return; }
      }
      const payload = { wedding_id: wedding.id, name: draft.name.trim(), capacity, shape: draft.shape, notes: draft.notes.trim() || null };
      const result = editing ? await supabase.from("seating_tables").update(payload).eq("id", editing.id).eq("wedding_id", wedding.id).select("id").single() : await supabase.from("seating_tables").insert(payload).select("id").single();
      if (result.error) throw result.error;
      setTableModal(false); setNotice(editing ? "Mesa actualizada." : "Mesa creada."); setQuery(""); setTableFilter("all"); await load();
    } catch { setFormError("No pudimos guardar la mesa. Tus datos siguen acá; intentá nuevamente."); }
    finally { setSaving(false); }
  }

  async function removeTable() {
    if (!editing || saving || !confirm(`¿Eliminar ${editing.name}? Sus invitados quedarán sin mesa.`)) return;
    setSaving(true); setFormError("");
    try {
      const supabase = createClient();
      const result = await supabase.from("seating_tables").delete().eq("id", editing.id).eq("wedding_id", wedding.id).select("id").single();
      if (result.error) throw result.error;
      setTableModal(false); setNotice("Mesa eliminada."); await load();
    } catch { setFormError("No pudimos eliminar la mesa. Intentá nuevamente."); }
    finally { setSaving(false); }
  }

  function clearDrag() {
    dragIdRef.current = "";
    setDraggedId(""); setDropTable("");
  }

  function startDrag(event: React.DragEvent<HTMLElement>, guestId: string) {
    if (saving || loading || placementLock.current || !partyGuests.some(g => g.id === guestId)) { event.preventDefault(); return; }
    dragIdRef.current = guestId;
    setDraggedId(guestId); setDropTable(""); setBoardError("");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", guestId);
  }

  async function assignGuest(guestId: string, tableId: string, fromModal: boolean) {
    if (saving || loading || placementLock.current || !guestId || !tableId) return;
    const report = fromModal ? setFormError : setBoardError;
    const previous = assignmentByGuest.get(guestId);
    if (previous?.table_id === tableId) return;
    if (previous && captainByTable.get(previous.table_id) === guestId && !confirm("Esta persona es capitán de su mesa actual. ¿Moverla? Tendrás que revisar esa designación en Capitanes de mesa.")) return;
    placementLock.current = true;
    setSaving(true); setFormError(""); setBoardError(""); setNotice("");
    try {
      const supabase = createClient();
      const [tableResult, assignmentResult, invitationResult] = await Promise.all([
        supabase.from("seating_tables").select("*").eq("id", tableId).eq("wedding_id", wedding.id).single(),
        supabase.from("table_assignments").select("*").eq("wedding_id", wedding.id),
        supabase.from("guest_invitations").select("*").eq("wedding_id", wedding.id).eq("guest_id", guestId).eq("event_type", "party").single(),
      ]);
      if (tableResult.error || assignmentResult.error || invitationResult.error || !tableResult.data || !invitationResult.data) throw new Error("load");
      const freshAssignments = (assignmentResult.data || []) as TableAssignment[];
      setAssignments(freshAssignments);
      if (!invitationResult.data.invited || invitationResult.data.rsvp === "declined") { report("Esta persona ya no está disponible para la Fiesta. Actualizá la lista."); return; }
      const current = freshAssignments.find(a => a.guest_id === guestId);
      if (current?.table_id === tableId) { report("Esta persona ya está en esa mesa."); return; }
      if (freshAssignments.filter(a => a.table_id === tableId).length >= tableResult.data.capacity) { report("Esta mesa está completa. Elegí otra con lugar disponible."); return; }
      const result = current
        ? await supabase.from("table_assignments").update({ table_id: tableId, seat_number: null }).eq("id", current.id).eq("wedding_id", wedding.id).eq("table_id", current.table_id).select("*").single()
        : await supabase.from("table_assignments").insert({ wedding_id: wedding.id, table_id: tableId, guest_id: guestId }).select("*").single();
      if (result.error || !result.data) throw new Error("save");
      const saved = result.data as TableAssignment;
      setAssignments(freshAssignments.filter(a => a.guest_id !== guestId).concat(saved));
      if (fromModal) setPlacementOpen(false);
      const g = guestById.get(guestId);
      setNotice(`${g ? name(g) : "Invitado"} · ${current ? "Trasladado" : "Asignado"} a ${tableResult.data.name}.`);
    } catch { report("No pudimos guardar la asignación. Actualizá la lista e intentá nuevamente."); }
    finally { placementLock.current = false; setSaving(false); }
  }

  async function placeGuest(event: React.FormEvent) {
    event.preventDefault();
    await assignGuest(selectedGuest, selectedTable, true);
  }

  function hoverTable(event: React.DragEvent<HTMLDivElement>, table: SeatingTable) {
    const id = dragIdRef.current;
    if (!id || saving || loading) return;
    event.preventDefault();
    const allowed = occupancy(table.id) < table.capacity && assignmentByGuest.get(id)?.table_id !== table.id;
    event.dataTransfer.dropEffect = allowed ? "move" : "none";
    if (dropTable !== table.id) setDropTable(table.id);
  }

  function dropGuest(event: React.DragEvent<HTMLDivElement>, table: SeatingTable) {
    event.preventDefault();
    const id = dragIdRef.current;
    clearDrag();
    if (!id || saving || loading || assignmentByGuest.get(id)?.table_id === table.id) return;
    if (occupancy(table.id) >= table.capacity) { setBoardError("Esta mesa está completa. Elegí otra con lugar disponible."); return; }
    void assignGuest(id, table.id, false);
  }

  async function unassign(assignment: TableAssignment) {
    if (saving) return;
    const guest = guestById.get(assignment.guest_id);
    if (!confirm(`¿Quitar ${guest ? name(guest) : "a esta persona"} de la mesa? Podrás asignarla nuevamente.`)) return;
    setSaving(true); setNotice("");
    try {
      const supabase = createClient();
      const result = await supabase.from("table_assignments").delete().eq("id", assignment.id).eq("wedding_id", wedding.id).select("id").single();
      if (result.error) throw result.error;
      setNotice("Invitado quitado de la mesa."); await load();
    } catch { setError("No pudimos quitar a esta persona de la mesa. Intentá nuevamente."); }
    finally { setSaving(false); }
  }

  const currentAssignment = assignmentByGuest.get(selectedGuest);
  return (
    <div className="min-w-0 space-y-5">
      <PageHeader eyebrow="Compartir la mesa, compartir el día" title="Mesas" description="Un lugar para cada invitado y una mesa donde disfrutar juntos. Organizamos a quienes vienen a la fiesta, incluso si todavía no confirmaron." actions={<div className="flex flex-wrap gap-2"><Link href="/mesas/plano" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-medium hover:bg-[var(--cream-2)]"><TableProperties size={17}/> Plano del salón</Link><Link href="/capitanes" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-medium hover:bg-[var(--cream-2)]"><Crown size={17}/> Capitanes de mesa</Link><Button className="min-h-11" disabled={saving} onClick={openNew}><Plus size={17} /> Nueva mesa</Button></div>} />
      <Card className="overflow-hidden border-[var(--moss-dark)] bg-[var(--ink)] p-5 text-white sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs text-[#c7d1b7]">La distribución de nuestra celebración</p><h2 className="mt-2 font-serif text-3xl">Un lugar para cada persona</h2></div><Armchair size={32} className="hidden text-[#c7d1b7] sm:block" /></div><p className="mt-3 text-sm text-white/75">{loading || error ? "Preparando la distribución…" : `${seatedPartyGuests} de ${partyGuests.length} invitados a la fiesta ya tienen mesa · ${confirmedGuests.length} confirmaron`}</p><div role="progressbar" aria-label="Invitados a la fiesta con mesa" aria-valuemin={0} aria-valuemax={100} aria-valuenow={loading || error ? undefined : progress} className="mt-4 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-[#c7d1b7]" style={{ width: `${loading || error ? 0 : progress}%` }} /></div></Card>
      <div className="grid min-w-0 grid-cols-3 gap-2 sm:gap-3">{[{ icon: TableProperties, label: "Mesas", value: tables.length, detail: `${totalCapacity} lugares` }, { icon: Armchair, label: "Con lugar", value: assignments.length, detail: "Personas asignadas" }, { icon: Users, label: "Sin mesa", value: unassigned.length, detail: "Por distribuir" }].map(({ icon: Icon, label, value, detail }) => <Card key={label} className="min-w-0 p-3 sm:p-4"><Icon size={18} className="text-[var(--moss)]" /><p className="mt-2 text-xs text-[var(--muted)]">{label}</p><p className="mt-1 text-2xl font-semibold">{loading || error ? "—" : value}</p><p className="mt-1 break-words text-[10px] leading-4 text-[var(--muted)]">{loading || error ? "Actualizando…" : detail}</p></Card>)}</div>
      {boardError ? <p role="alert" className="rounded-xl bg-[var(--burgundy-soft)] p-3 text-sm text-[var(--burgundy)]">{boardError}</p> : null}
      {notice ? <p role="status" className="rounded-xl bg-[var(--moss-soft)] p-3 text-sm text-[var(--moss-dark)]">{notice}</p> : null}
      {error ? <div role="alert" className="rounded-xl bg-[var(--burgundy-soft)] p-4 text-sm text-[var(--burgundy)]">{error}<Button className="mt-2" disabled={loading} variant="secondary" onClick={() => void load()}>Reintentar</Button></div> : null}
      {!loading && !error && needsReview.length > 0 ? <p role="status" className="rounded-xl bg-[var(--burgundy-soft)] p-4 text-sm text-[var(--burgundy)]">Hay {needsReview.length} {needsReview.length === 1 ? "lugar reservado para una persona que ya no figura como asistente" : "lugares reservados para personas que ya no figuran como asistentes"}. Revisá las mesas marcadas para liberar esos lugares.</p> : null}
      {loading ? <div role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-[var(--muted)]"><Loader2 size={18} className="animate-spin" /> Actualizando nuestras mesas…</div> : error ? null : <>
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)] 2xl:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="min-w-0 lg:sticky lg:top-20">
            <Card className="flex min-w-0 flex-col overflow-hidden lg:max-h-[calc(100dvh-6rem)]">
              <div className="shrink-0 space-y-3 border-b border-[var(--line)] p-4">
                <div className="flex items-center justify-between gap-2"><h2 className="font-serif text-xl">Sin mesa</h2><span className="rounded-full bg-[var(--moss-soft)] px-2 py-1 text-xs font-semibold">{unassigned.length}</span></div>
                <p className="text-xs text-[var(--muted)]">Arrastrá a cada invitado hacia una mesa. También podés tocar su nombre para asignarlo.</p>
                <Input aria-label="Buscar invitado sin mesa" className="min-w-0 w-full" value={guestQuery} onChange={event=>setGuestQuery(event.target.value)} placeholder="Nombre o familia…"/>
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={confirmedOnly} onChange={event=>setConfirmedOnly(event.target.checked)}/> Solo confirmados</label>
                <p className="text-xs text-[var(--muted)]">{filteredUnassigned.length} visibles</p>
              </div>
              <div className="min-h-0 max-h-64 space-y-2 overflow-y-auto overscroll-contain p-3 lg:max-h-none">
                {unassignedSections.map(section=><div key={section.id} className="space-y-2"><div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--moss-soft)] px-2.5 py-2 text-xs font-semibold text-[var(--moss-dark)]"><span className="break-words">{section.label}</span><span className="shrink-0 rounded-full bg-white/80 px-2 py-0.5 tabular-nums">{section.guests.length}</span></div>{section.guests.map(guest=><button key={guest.id} type="button" draggable={!saving} onDragStart={event=>startDrag(event,guest.id)} onDragEnd={clearDrag} disabled={saving} onClick={()=>openPlacement("",guest.id)} className={`flex w-full min-w-0 items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--cream)] p-2.5 text-left transition hover:bg-[var(--moss-soft)] lg:cursor-grab lg:active:cursor-grabbing ${draggedId===guest.id?"opacity-50":""}`}>
                  <GripVertical size={17} className="shrink-0 text-[var(--muted)]" aria-hidden="true"/><span className="min-w-0 flex-1"><span className="block break-words text-sm font-medium">{name(guest)}</span><span className="block break-words text-[11px] text-[var(--muted)]">{invitationByGuest.get(guest.id)?.rsvp==="confirmed"?"Confirmado":"Por confirmar"}</span></span>
                </button>)}</div>)}
                {!filteredUnassigned.length?<p className="p-2 text-sm text-[var(--muted)]">{unassigned.length?"No hay personas con este filtro.":partyGuests.length?"¡Todos los invitados tienen mesa!":"Todavía no hay invitados a la Fiesta."}</p>:null}
              </div>
              <div className="shrink-0 border-t border-[var(--line)] p-3"><Button className="w-full" variant="secondary" size="sm" disabled={saving||!unassigned.length||!tables.some(t=>occupancy(t.id)<t.capacity)} onClick={()=>openPlacement()}><UserPlus size={15}/> Asignar lugar</Button></div>
            </Card>
          </aside>
          <section className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-serif text-xl">Distribución de mesas</h2>{saving?<span role="status" className="flex items-center gap-2 text-xs text-[var(--muted)]"><Loader2 size={15} className="animate-spin"/> Guardando…</span>:null}</div>
            {draggedId?<p role="status" className="rounded-xl bg-[var(--moss-soft)] p-3 text-sm">Soltá a {guestById.get(draggedId)?name(guestById.get(draggedId)!):"este invitado"} en una mesa con lugares libres.</p>:null}
        <Card className="min-w-0 p-4"><div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_220px]"><Input aria-label="Buscar mesa o invitado asignado" className="min-w-0 w-full" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar mesa o invitado asignado…" /><Select aria-label="Filtrar mesas" className="min-w-0 w-full" value={tableFilter} onChange={(event) => setTableFilter(event.target.value)}><option value="all">Todas las mesas</option><option value="free">Con lugares libres</option><option value="full">Completas</option></Select></div></Card>
        {visibleTables.length ? <div className="grid min-w-0 grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-2 2xl:grid-cols-3">{visibleTables.map((table) => {
          const tableAssignments = assignments.filter((assignment) => assignment.table_id === table.id);
          const full = tableAssignments.length >= table.capacity;
          return <div key={table.id} onDragOver={event=>hoverTable(event,table)} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDropTable(current=>current===table.id?"":current);}} onDrop={event=>dropGuest(event,table)} className={`min-w-0 rounded-2xl transition ${draggedId&&dropTable===table.id?(full||assignmentByGuest.get(draggedId)?.table_id===table.id?"ring-2 ring-red-400":"ring-2 ring-[var(--moss)] ring-offset-2"):""}`}><Card className="min-w-0 overflow-hidden"><div className="border-b border-[var(--line)] bg-[var(--cream-2)] p-4"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><h2 className="break-words font-serif text-2xl">{table.name}</h2><p className="mt-1 text-xs text-[var(--muted)]">{table.shape === "round" ? "Redonda" : table.shape === "rectangular" ? "Rectangular" : "Otra forma"}</p></div><Button className="min-h-11 shrink-0" variant="ghost" size="sm" disabled={saving} onClick={() => openEdit(table)} aria-label={`Editar ${table.name}`}><Pencil size={15} /></Button></div><div className="mt-3 flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-semibold">{tableAssignments.length} / {table.capacity} lugares</span><StatusBadge tone={full ? "burgundy" : "moss"}>{tableAssignments.length > table.capacity ? "Revisar capacidad" : full ? "Completa" : `${table.capacity - tableAssignments.length} libres`}</StatusBadge></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white"><div className={`h-full rounded-full ${full ? "bg-[var(--burgundy)]" : "bg-[var(--moss)]"}`} style={{ width: `${Math.min(100, tableAssignments.length / table.capacity * 100)}%` }} /></div>{table.notes ? <p className="mt-3 whitespace-pre-line break-words text-xs leading-5 text-[var(--muted)]">{table.notes}</p> : null}</div>
            <ul className="space-y-1 p-2">{tableAssignments.map((assignment) => {
              const guest = guestById.get(assignment.guest_id);
              const invitation = invitationByGuest.get(assignment.guest_id);
              const invalid = !invitation?.invited || invitation.rsvp === "declined";
              const isCaptain = captainByTable.get(table.id) === assignment.guest_id;
              const guestName = guest ? name(guest) : "Invitado sin datos";
              const status = invalid ? "Revisar asistencia" : invitation?.rsvp === "confirmed" ? "Confirmado" : "Por confirmar";
              const category = guest?.group_id ? groupById.get(guest.group_id) : undefined;
              return <li key={assignment.id} draggable={!saving && !invalid && !!guest} onDragStart={event=>startDrag(event,assignment.guest_id)} onDragEnd={clearDrag} className={`min-w-0 rounded-lg border px-1.5 py-1 transition ${!invalid&&!saving?"lg:cursor-grab lg:active:cursor-grabbing":""} ${draggedId===assignment.guest_id?"opacity-50":""} ${invalid ? "border-[var(--burgundy)]/25 bg-[var(--burgundy-soft)]/40" : isCaptain ? "border-amber-300 bg-amber-50" : "border-[var(--line)] bg-[var(--cream)]"}`}>
                <div className="flex min-w-0 items-center gap-1.5">
                  <GripVertical size={13} className="shrink-0 text-[var(--muted)]" aria-hidden="true"/>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5"><p className="min-w-0 break-words text-xs font-semibold leading-snug">{guestName}</p>{isCaptain?<span title={invalid?"Capitán · revisar":"Capitán"} aria-label={invalid?"Capitán · revisar":"Capitán"} className="inline-flex items-center text-amber-700"><Crown size={14} aria-hidden="true"/></span>:null}{guest?.is_child?<Baby size={12} className="shrink-0 text-[var(--moss)]" aria-label="Niño/a"/>:null}</div>
                    <p className="mt-0.5 break-words text-[10px] leading-snug text-[var(--muted)]">{category?<>{category} · </>:null}<span className={invalid?"font-medium text-[var(--burgundy)]":invitation?.rsvp==="confirmed"?"text-[var(--moss-dark)]":""}>{status}</span></p>
                    {guest?.dietary_notes?<p className="mt-0.5 break-words text-[10px] leading-snug text-[var(--burgundy)]">Alimentación: {guest.dietary_notes}</p>:null}
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button type="button" className="h-10 w-9 p-0 sm:h-7 sm:w-7" variant="ghost" size="sm" disabled={saving || invalid} title="Mover de mesa" aria-label={"Mover a "+guestName} onClick={()=>openPlacement("",assignment.guest_id)}><ArrowRightLeft size={13}/></Button>
                    <Button type="button" className="h-10 w-9 p-0 sm:h-7 sm:w-7" variant="ghost" size="sm" disabled={saving} title="Quitar de la mesa" aria-label={"Quitar a "+guestName+" de la mesa"} onClick={()=>void unassign(assignment)}><Trash2 size={13}/></Button>
                  </div>
                </div>
              </li>;
            })}{!tableAssignments.length ? <li className="py-6 text-center"><Armchair size={26} className="mx-auto text-[var(--moss)]" /><p className="mt-2 font-serif text-xl">Una mesa por compartir</p><p className="mt-1 text-xs text-[var(--muted)]">Todavía no tiene invitados.</p></li> : null}</ul><div className="border-t border-[var(--line)] p-3"><Button className="min-h-11 w-full" variant="secondary" disabled={saving || full || !unassigned.length} onClick={() => openPlacement(table.id)}><UserPlus size={15} />{full ? "Mesa completa" : "Asignar invitado"}</Button></div>
          </Card></div>;
        })}</div> : <EmptyState icon={TableProperties} title={tables.length ? "Sin mesas con este filtro" : "Armemos nuestras mesas"} description={tables.length ? "Probá otra búsqueda o elegí todas las mesas." : "Creá la primera mesa con la capacidad que tendrá en el salón."} action={<Button disabled={saving} onClick={openNew}><Plus size={16} /> Nueva mesa</Button>} />}
          </section>
        </div>
      </>}
      <Modal open={tableModal} onClose={() => { if (!saving) setTableModal(false); }} title={editing ? "Editar mesa" : "Nueva mesa"} size="sm"><form onSubmit={saveTable} className="grid min-w-0 gap-4">{formError ? <p role="alert" className="rounded-xl bg-[var(--burgundy-soft)] p-3 text-sm text-[var(--burgundy)]">{formError}</p> : null}<fieldset disabled={saving} className="grid min-w-0 gap-4"><Field label="Nombre"><Input required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Mesa 1" /></Field><div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2"><Field label="Capacidad"><Input required type="number" min="1" max="30" step="1" value={draft.capacity} onChange={(event) => setDraft({ ...draft, capacity: event.target.value })} /></Field><Field label="Forma"><Select value={draft.shape} onChange={(event) => setDraft({ ...draft, shape: event.target.value })}><option value="round">Redonda</option><option value="rectangular">Rectangular</option><option value="other">Otra</option></Select></Field></div><Field label="Notas"><Textarea value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></Field><div className="flex flex-wrap justify-between gap-2"><div>{editing ? <Button type="button" variant="danger" onClick={() => void removeTable()}><Trash2 size={15} />Eliminar</Button> : null}</div><div className="flex gap-2"><Button type="button" variant="secondary" onClick={() => setTableModal(false)}>Cancelar</Button><Button type="submit">{saving ? <Loader2 size={15} className="animate-spin" /> : null}Guardar</Button></div></div></fieldset></form></Modal>
      <Modal open={placementOpen} onClose={() => { if (!saving) setPlacementOpen(false); }} title={currentAssignment ? "Mover invitado de mesa" : "Asignar un lugar"} size="sm"><form onSubmit={placeGuest} className="grid min-w-0 gap-4">{formError ? <p role="alert" className="rounded-xl bg-[var(--burgundy-soft)] p-3 text-sm text-[var(--burgundy)]">{formError}</p> : null}<fieldset disabled={saving} className="grid min-w-0 gap-4"><Input aria-label="Buscar invitado para asignar" className="min-w-0 w-full" value={placementQuery} onChange={(event) => setPlacementQuery(event.target.value)} placeholder="Buscar nombre o familia…" /><Field label="Invitado"><Select aria-label="Invitado" required className="min-w-0 w-full" value={selectedGuest} onChange={(event) => setSelectedGuest(event.target.value)}><option value="">Seleccionar persona…</option>{availableSections.map(section => <optgroup key={section.id} label={section.label}>{section.guests.map((guest) => { const current = assignmentByGuest.get(guest.id); return <option key={guest.id} value={guest.id}>{name(guest)} · {current ? tableById.get(current.table_id)?.name || "Con mesa" : "Sin mesa"}{invitationByGuest.get(guest.id)?.rsvp === "confirmed" ? " · Confirmado" : " · Por confirmar"}</option>; })}</optgroup>)}</Select></Field><Field label="Mesa de destino"><Select aria-label="Mesa de destino" required className="min-w-0 w-full" value={selectedTable} onChange={(event) => setSelectedTable(event.target.value)}><option value="">Elegir mesa…</option>{tables.map((table) => <option key={table.id} value={table.id} disabled={occupancy(table.id) >= table.capacity || currentAssignment?.table_id === table.id}>{table.name} · {Math.max(0, table.capacity - occupancy(table.id))} lugares libres{currentAssignment?.table_id === table.id ? " · Mesa actual" : ""}</option>)}</Select></Field>{currentAssignment ? <p className="rounded-xl bg-[var(--cream-2)] p-3 text-xs leading-5 text-[var(--muted)]">Actualmente está en {tableById.get(currentAssignment.table_id)?.name || "otra mesa"}. Al guardar, su lugar se traslada a la mesa elegida.</p> : <p className="text-xs leading-5 text-[var(--muted)]">Cada persona ocupa un lugar, incluidos los niños. La lista incluye invitados a la fiesta que todavía no confirmaron.</p>}<div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setPlacementOpen(false)}>Cancelar</Button><Button type="submit" disabled={!selectedGuest || !selectedTable}>{saving ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}{currentAssignment ? "Guardar traslado" : "Asignar"}</Button></div></fieldset></form></Modal>
    </div>
  );
}
