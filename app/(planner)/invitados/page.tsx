"use client";

import Link from "next/link";
import { LayoutGrid, List, ListChecks, ArrowDown, ArrowUp, ArrowUpDown, TableProperties, Baby, CheckCircle2, Clock3, Loader2, Pencil, Plus, Search, Trash2, UserRoundPlus, Users } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { GuestExcel } from "@/components/planner/guest-excel";
import { capitalizeName } from "@/lib/guest-workbook";
import { PageHeader } from "@/components/planner/page-header";
import { useWedding } from "@/components/planner/wedding-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { StatusBadge } from "@/components/ui/status-badge";
import { EVENT_LABELS, RSVP_STATUS } from "@/lib/constants";
import { createClient } from "@/lib/supabase/client";
import { DEFAULT_GROUP_ORDER, GUEST_SORT_MODES, GROUP_TYPE_LABELS, guestGroupType, normalizeGroupOrder, sortGuests, type GuestSortMode, type GroupOrderKey } from "@/lib/guest-order";
import type { Guest, GuestGroup, GuestInvitation, TableAssignment } from "@/lib/types";

type EventKey = "civil" | "church" | "party";
type InviteDraft = Record<EventKey, { invited: boolean; rsvp: "pending" | "confirmed" | "declined" }>;

const blankInvites: InviteDraft = {
  civil: { invited: false, rsvp: "pending" },
  church: { invited: false, rsvp: "pending" },
  party: { invited: true, rsvp: "pending" },
};

const blankGuest = {
  first_name: "",
  last_name: "",
  group_id: "",
  phone: "",
  email: "",
  relationship_side: "both",
  is_child: false,
  dietary_notes: "",
  notes: "",
};

export default function GuestsPage() {
  const { wedding } = useWedding();
  const [guests, setGuests] = useState<Guest[]>([]);
  const [groups, setGroups] = useState<GuestGroup[]>([]);
  const [invitations, setInvitations] = useState<GuestInvitation[]>([]);
  const [query, setQuery] = useState("");
  const [eventFilter, setEventFilter] = useState("all");
  const [rsvpFilter, setRsvpFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editing, setEditing] = useState<Guest | null>(null);
  const [draft, setDraft] = useState(blankGuest);
  const [inviteDraft, setInviteDraft] = useState<InviteDraft>(blankInvites);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState<"list" | "grid">("list");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkError, setBulkError] = useState("");
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);
  const [deleteAllText, setDeleteAllText] = useState("");
  const [deleteAllError, setDeleteAllError] = useState("");
  const [groupName, setGroupName] = useState("");
  const [groupType, setGroupType] = useState("family");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [groupError, setGroupError] = useState("");
  const [groupSaving, setGroupSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [savedGuestId, setSavedGuestId] = useState<string | null>(null);
  const [groupFilter, setGroupFilter] = useState("all");
  const [sideFilter, setSideFilter] = useState("all");
  const [sortMode, setSortMode] = useState<GuestSortMode>("last_name");
  const [groupOrder, setGroupOrder] = useState<GroupOrderKey[]>(DEFAULT_GROUP_ORDER);
  const [orderLoadedFor, setOrderLoadedFor] = useState<string | null>(null);
  const orderStorageKey = `wedding:${wedding.id}:guest-order`;
  const [assignments, setAssignments] = useState<TableAssignment[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const [guestRes, groupRes, invitationRes, assignmentRes] = await Promise.all([
        supabase.from("guests").select("*").eq("wedding_id", wedding.id).order("last_name").order("first_name"),
        supabase.from("guest_groups").select("*").eq("wedding_id", wedding.id).order("name"),
        supabase.from("guest_invitations").select("*").eq("wedding_id", wedding.id),
        supabase.from("table_assignments").select("*").eq("wedding_id", wedding.id),
      ]);
      if ([guestRes, groupRes, invitationRes, assignmentRes].some((result) => result.error)) throw new Error("load");
      setGuests((guestRes.data || []) as Guest[]); setGroups((groupRes.data || []) as GuestGroup[]); setInvitations((invitationRes.data || []) as GuestInvitation[]); setAssignments((assignmentRes.data || []) as TableAssignment[]); setError("");
    } catch { setError("No pudimos actualizar la lista de invitados. Intentá nuevamente."); }
    finally { setLoading(false); }
  }, [wedding.id]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      let mode: GuestSortMode = "last_name";
      let order = DEFAULT_GROUP_ORDER;
      try {
        const saved = JSON.parse(window.localStorage.getItem(orderStorageKey) || "null");
        if (saved && typeof saved === "object") {
          if (GUEST_SORT_MODES.includes(saved.mode)) mode = saved.mode;
          order = normalizeGroupOrder(saved.order);
        }
      } catch { /* A blocked or outdated browser preference does not affect the guest list. */ }
      setSortMode(mode); setGroupOrder(order); setOrderLoadedFor(orderStorageKey);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [orderStorageKey]);
  useEffect(() => {
    if (orderLoadedFor !== orderStorageKey) return;
    try { window.localStorage.setItem(orderStorageKey, JSON.stringify({ mode: sortMode, order: groupOrder })); } catch { /* Sorting still works when browser storage is unavailable. */ }
  }, [sortMode, groupOrder, orderLoadedFor, orderStorageKey]);
  function moveGroupType(index: number, direction: -1 | 1) {
    setGroupOrder((current) => {
      const next = [...current], destination = index + direction;
      if (destination < 0 || destination >= next.length) return current;
      [next[index], next[destination]] = [next[destination], next[index]];
      return next;
    });
  }
  const searchText = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

  const invitationsByGuest = useMemo(() => {
    const map = new Map<string, GuestInvitation[]>();
    invitations.forEach((invitation) => map.set(invitation.guest_id, [...(map.get(invitation.guest_id) || []), invitation]));
    return map;
  }, [invitations]);

  const groupById = useMemo(() => new Map(groups.map((group) => [group.id, group])), [groups]);

  const visible = useMemo(() => sortGuests(guests.filter((guest) => {
    const text = searchText(`${guest.first_name} ${guest.last_name} ${groupById.get(guest.group_id || "")?.name || ""}`);
    if (!text.includes(searchText(query))) return false;
    if (groupFilter !== "all" && (groupFilter === "none" ? !!guest.group_id : guest.group_id !== groupFilter)) return false;
    if (sideFilter !== "all" && guest.relationship_side !== sideFilter) return false;
    const inv = invitationsByGuest.get(guest.id) || [];
    if (eventFilter !== "all" && !inv.some((i) => i.event_type === eventFilter && i.invited)) return false;
    if (rsvpFilter !== "all" && !inv.some((i) => i.invited && (eventFilter === "all" || i.event_type === eventFilter) && i.rsvp === rsvpFilter)) return false;
    return true;
  }), groupById, sortMode, groupOrder), [guests, groupById, invitationsByGuest, query, eventFilter, rsvpFilter, groupFilter, sideFilter, sortMode, groupOrder]);

  const stats = useMemo(() => ({
    total: guests.length,
    civil: invitations.filter((i) => i.event_type === "civil" && i.invited).length,
    church: invitations.filter((i) => i.event_type === "church" && i.invited).length,
    party: invitations.filter((i) => i.event_type === "party" && i.invited).length,
    confirmedParty: invitations.filter((i) => i.event_type === "party" && i.invited && i.rsvp === "confirmed").length,
  }), [guests, invitations]);

  function openNew() {
    setFormError(""); setSavedGuestId(null);
    setEditing(null);
    setDraft(blankGuest);
    setInviteDraft(blankInvites);
    setModalOpen(true);
  }

  function openEdit(guest: Guest) {
    setFormError(""); setSavedGuestId(null);
    setEditing(guest);
    setDraft({
      first_name: guest.first_name,
      last_name: guest.last_name,
      group_id: guest.group_id || "",
      phone: guest.phone || "",
      email: guest.email || "",
      relationship_side: guest.relationship_side,
      is_child: guest.is_child,
      dietary_notes: guest.dietary_notes || "",
      notes: guest.notes || "",
    });
    const current = invitationsByGuest.get(guest.id) || [];
    const next: InviteDraft = structuredClone(blankInvites);
    (Object.keys(next) as EventKey[]).forEach((key) => {
      const invitation = current.find((i) => i.event_type === key);
      next[key] = invitation ? { invited: invitation.invited, rsvp: invitation.rsvp } : { invited: false, rsvp: "pending" };
    });
    setInviteDraft(next);
    setModalOpen(true);
  }

  async function saveGuest(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setFormError("");
    if (!draft.first_name.trim() || !draft.last_name.trim()) { setFormError("Completá nombre y apellido."); return; }
    const guestIdBefore = editing?.id || savedGuestId;
    const leavingParty = !inviteDraft.party.invited || inviteDraft.party.rsvp === "declined";
    if (guestIdBefore && leavingParty && assignments.some((assignment) => assignment.guest_id === guestIdBefore) && !confirm("Esta persona tiene una mesa asignada. Si ya no asiste a la fiesta, su lugar seguirá reservado hasta que lo quites desde Mesas. ¿Guardar el cambio?")) return;
    setSaving(true);
    let guestWritten = false;
    try {
      const supabase = createClient();
      const payload = { wedding_id: wedding.id, first_name: capitalizeName(draft.first_name), last_name: capitalizeName(draft.last_name), group_id: draft.group_id || null, phone: draft.phone.trim() || null, email: draft.email.trim() || null, relationship_side: draft.relationship_side, is_child: draft.is_child, dietary_notes: draft.dietary_notes.trim() || null, notes: draft.notes.trim() || null };
      const result = guestIdBefore
        ? await supabase.from("guests").update(payload).eq("id", guestIdBefore).eq("wedding_id", wedding.id).select("id").single()
        : await supabase.from("guests").insert(payload).select("id").single();
      if (result.error || !result.data) throw new Error("guest");
      const guestId = result.data.id;
      guestWritten = true;
      setSavedGuestId(guestId);
      const rows = (Object.keys(inviteDraft) as EventKey[]).map((key) => ({ wedding_id: wedding.id, guest_id: guestId, event_type: key, invited: inviteDraft[key].invited, rsvp: inviteDraft[key].invited ? inviteDraft[key].rsvp : "pending" }));
      const invitationsResult = await supabase.from("guest_invitations").upsert(rows, { onConflict: "guest_id,event_type" });
      if (invitationsResult.error) throw new Error("invitations");
      setModalOpen(false); setNotice("Invitado y confirmaciones guardados.");
      setQuery(""); setEventFilter("all"); setRsvpFilter("all"); setGroupFilter("all"); setSideFilter("all");
      await load();
    } catch {
      setFormError(guestWritten ? "Los datos de la persona se guardaron, pero sus invitaciones no pudieron actualizarse. Reintentá guardar para completar el cambio." : "No pudimos guardar el invitado. Tus datos siguen acá; intentá nuevamente.");
      if (guestWritten) await load();
    } finally { setSaving(false); }
  }

  async function saveGroup(event: React.FormEvent) {
    event.preventDefault();
    if (groupSaving) return;
    setGroupError("");
    if (!groupName.trim()) { setGroupError("Escribí un nombre para el grupo."); return; }
    if (groups.some((group) => searchText(group.name) === searchText(groupName))) { setGroupError("Ya existe un grupo con este nombre. Podés seleccionarlo en el formulario del invitado."); return; }
    setGroupSaving(true);
    try {
      const supabase = createClient();
      const result = await supabase.from("guest_groups").insert({ wedding_id: wedding.id, name: groupName.trim(), group_type: groupType }).select("*").single();
      if (result.error || !result.data) throw new Error("group");
      setGroups((current) => [...current, result.data as GuestGroup].sort((a, b) => a.name.localeCompare(b.name)));
      setDraft((current) => ({ ...current, group_id: result.data.id }));
      setGroupName(""); setGroupModalOpen(false);
    } catch { setGroupError("No pudimos crear el grupo. Intentá nuevamente."); }
    finally { setGroupSaving(false); }
  }

  async function removeGuest(guest: Guest) {
    if (saving || !confirm(`¿Eliminar a ${guest.first_name} ${guest.last_name}?`)) return;
    setSaving(true); setFormError("");
    try {
      const supabase = createClient();
      const result = await supabase.from("guests").delete().eq("id", guest.id).eq("wedding_id", wedding.id).select("id").single();
      if (result.error) throw result.error;
      setModalOpen(false); setNotice("Invitado eliminado."); await load();
    } catch { setFormError("No pudimos eliminar el invitado. Intentá nuevamente."); }
    finally { setSaving(false); }
  }

  async function removeAllGuests() {
    if (saving || loading || error || deleteAllText !== "ELIMINAR") return;
    setSaving(true); setDeleteAllError(""); setNotice("");
    try {
      const supabase = createClient();
      const result = await supabase.from("guests").delete({ count: "exact" }).eq("wedding_id", wedding.id);
      if (result.error) throw result.error;
      if (!result.count) throw new Error("No se eliminaron registros");
      setDeleteAllOpen(false); setDeleteAllText("");
      setQuery(""); setEventFilter("all"); setRsvpFilter("all"); setGroupFilter("all"); setSideFilter("all");
      setNotice(`Se eliminaron ${result.count} invitados.`);
      await load();
    } catch {
      setDeleteAllError("No pudimos eliminar todos los invitados. Revisá la lista e intentá nuevamente.");
    } finally { setSaving(false); }
  }

  function toggleGuest(id: string) {
    setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  }

  function guestCheckbox(guest: Guest) {
    return selecting ? <input type="checkbox" className="h-5 w-5 shrink-0 accent-[var(--moss)]" aria-label={`Seleccionar a ${guest.first_name} ${guest.last_name}`} checked={selected.includes(guest.id)} disabled={saving} onChange={() => toggleGuest(guest.id)} /> : null;
  }

  async function changeSelectedInvitations(type: EventKey, invited: boolean) {
    if (saving || loading || error || !selected.length) return;
    const ids = guests.filter((guest) => selected.includes(guest.id)).map((guest) => guest.id);
    const label = EVENT_LABELS[type];
    const action = invited ? "Invitar" : "Desinvitar";
    const assigned = !invited && type === "party" ? assignments.filter((assignment) => ids.includes(assignment.guest_id)).length : 0;
    const warning = invited ? "Se conservarán las confirmaciones existentes." : "Se restablecerán a pendiente las confirmaciones de este evento. No se eliminarán los invitados.";
    if (!ids.length || !confirm(`¿${action} a ${ids.length} personas seleccionadas — ${label}? ${warning}${assigned ? ` Hay ${assigned} asignaciones de mesa vinculadas; sus lugares seguirán reservados hasta que los quites desde Mesas.` : ""}`)) return;
    setSaving(true); setBulkError(""); setNotice("");
    try {
      const supabase = createClient();
      if (invited) {
        const rows = ids.map((id) => ({ wedding_id: wedding.id, guest_id: id, event_type: type, invited: true, rsvp: "pending" }));
        const inserted = await supabase.from("guest_invitations").upsert(rows, { onConflict: "guest_id,event_type", ignoreDuplicates: true });
        if (inserted.error) throw inserted.error;
        const updated = await supabase.from("guest_invitations").update({ invited: true }).eq("wedding_id", wedding.id).eq("event_type", type).in("guest_id", ids).select("guest_id");
        if (updated.error || updated.data?.length !== ids.length) throw new Error("bulk invitation");
      } else {
        const rows = ids.map((id) => ({ wedding_id: wedding.id, guest_id: id, event_type: type, invited: false, rsvp: "pending" }));
        const updated = await supabase.from("guest_invitations").upsert(rows, { onConflict: "guest_id,event_type" }).select("guest_id");
        if (updated.error || updated.data?.length !== ids.length) throw new Error("bulk uninvite");
      }
      setNotice(`${label}: ${ids.length} personas quedaron ${invited ? "invitadas" : "sin invitación"}.`);
      await load();
    } catch {
      setBulkError("No pudimos completar la operación. Revisá la lista y reintentá.");
      await load();
    } finally { setSaving(false); }
  }

  function invitationFor(guestId: string, type: EventKey) {
    return (invitationsByGuest.get(guestId) || []).find((invitation) => invitation.event_type === type);
  }

  const partyPending = invitations.filter((invitation) => invitation.event_type === "party" && invitation.invited && invitation.rsvp === "pending").length;
  const sideName = (side: string) => side === "agustin" ? wedding.partner_two_name : side === "agustina" ? wedding.partner_one_name : "Ambos";
  function eventBadge(guestId: string, type: EventKey) {
    const invitation = invitationFor(guestId, type);
    return invitation?.invited ? <StatusBadge tone={invitation.rsvp === "confirmed" ? "success" : invitation.rsvp === "declined" ? "danger" : "warning"}>{RSVP_STATUS[invitation.rsvp]}</StatusBadge> : <span className="text-xs text-[var(--muted)]">Sin invitación</span>;
  }

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader eyebrow="Las personas que queremos cerca" title="Invitados" description="Nuestra lista, sus confirmaciones y los detalles para que cada persona se sienta bienvenida." actions={<div className="flex flex-wrap gap-2"><Link href="/souvenirs" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-medium hover:bg-[var(--cream-2)]">Souvenirs y regalos</Link><Link href="/mesas" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-medium hover:bg-[var(--cream-2)]"><TableProperties size={17} /> Organizar mesas</Link><Button className="min-h-11" disabled={selecting || saving} onClick={openNew}><UserRoundPlus size={17} /> Agregar invitado</Button></div>} />
      <Card className="overflow-hidden border-[var(--moss-dark)] bg-[var(--ink)] p-5 text-white sm:p-6"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs text-[#c7d1b7]">Nuestra celebración, juntos</p><h2 className="mt-2 font-serif text-3xl">Un lugar para cada historia</h2></div><p className="text-sm text-white/75">{loading || error ? "Actualizando…" : `${stats.total} personas · Meta aproximada: ${wedding.guest_target}`}</p></div><div className="mt-4 flex flex-wrap gap-2">{([{ key: "civil", label: "Civil", value: stats.civil }, { key: "church", label: "Iglesia", value: stats.church }, { key: "party", label: "Fiesta", value: stats.party }]).map(({ key, label, value }) => <button key={key} aria-pressed={eventFilter === key} onClick={() => setEventFilter(eventFilter === key ? "all" : key)} style={{ fontSize: "12px" }} className={`min-h-11 rounded-full border px-4 ${eventFilter === key ? "border-[#c7d1b7] bg-[#c7d1b7] text-[var(--ink)]" : "border-white/20 bg-white/5 text-white/80"}`}>{label} · {loading || error ? "—" : value}</button>)}</div></Card>
      <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">{[{ label: "En nuestra lista", value: stats.total, icon: Users }, { label: "Fiesta confirmados", value: stats.confirmedParty, icon: CheckCircle2 }, { label: "Fiesta por responder", value: partyPending, icon: Clock3 }, { label: "Niños en la lista", value: guests.filter((guest) => guest.is_child).length, icon: Baby }].map(({ label, value, icon: Icon }) => <Card key={label} className="min-w-0 p-4"><Icon size={18} className="text-[var(--moss)]" /><p className="mt-2 text-xs text-[var(--muted)]">{label}</p><p className="mt-1 text-2xl font-semibold">{loading || error ? "—" : value}</p></Card>)}</div>
      {notice ? <p role="status" className="rounded-xl bg-[var(--moss-soft)] p-3 text-sm text-[var(--moss-dark)]">{notice}</p> : null}
      {error ? <div role="alert" className="rounded-xl bg-[var(--burgundy-soft)] p-4 text-sm text-[var(--burgundy)]">{error}<Button className="mt-2" disabled={loading} variant="secondary" onClick={() => void load()}>Reintentar</Button></div> : null}
      <GuestExcel weddingId={wedding.id} guests={guests} groups={groups} invitations={invitations} disabled={loading || !!error || saving || deleteAllOpen || selecting} onChanged={load} />
      <div className="flex justify-end"><Button variant="danger" disabled={loading || !!error || saving || selecting || !guests.length} onClick={() => { setDeleteAllText(""); setDeleteAllError(""); setDeleteAllOpen(true); }}><Trash2 size={16} /> Eliminar todos los invitados</Button></div>
      <Card className="min-w-0 p-4"><div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <div className="relative min-w-0 sm:col-span-2 xl:col-span-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" size={16} /><Input aria-label="Buscar invitado" className="min-w-0 w-full pl-9" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nombre o grupo…" /></div>
        <Select aria-label="Filtrar por evento" className="min-w-0 w-full" value={eventFilter} onChange={(event) => setEventFilter(event.target.value)}><option value="all">Todos los eventos</option><option value="civil">Civil</option><option value="church">Iglesia</option><option value="party">Fiesta</option></Select>
        <Select aria-label="Filtrar por confirmación" className="min-w-0 w-full" value={rsvpFilter} onChange={(event) => setRsvpFilter(event.target.value)}><option value="all">Todas las respuestas</option><option value="pending">Por responder</option><option value="confirmed">Confirmados</option><option value="declined">No asisten</option></Select>
        <Select aria-label="Filtrar por grupo" className="min-w-0 w-full" value={groupFilter} onChange={(event) => setGroupFilter(event.target.value)}><option value="all">Todas las familias y grupos</option><option value="none">Sin grupo</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</Select>
        <Select aria-label="Filtrar por vínculo" className="min-w-0 w-full" value={sideFilter} onChange={(event) => setSideFilter(event.target.value)}><option value="all">Todos los vínculos</option><option value="both">Ambos</option><option value="agustina">{wedding.partner_one_name}</option><option value="agustin">{wedding.partner_two_name}</option></Select>
      </div><div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-[var(--muted)]">{loading ? "Cargando…" : `${visible.length} personas en esta vista`}{eventFilter === "all" && rsvpFilter !== "all" ? " · Respuesta en cualquiera de los eventos" : ""}</p>{query || eventFilter !== "all" || rsvpFilter !== "all" || groupFilter !== "all" || sideFilter !== "all" ? <button className="min-h-11 text-sm font-semibold text-[var(--moss)]" onClick={() => { setQuery(""); setEventFilter("all"); setRsvpFilter("all"); setGroupFilter("all"); setSideFilter("all"); }}>Limpiar filtros</button> : null}</div></Card>
      <Card className="min-w-0 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-start gap-2"><ArrowUpDown size={18} className="mt-0.5 shrink-0 text-[var(--moss)]" /><div><h2 className="text-sm font-semibold">Orden de la lista</h2><p className="mt-1 text-xs text-[var(--muted)]">Elegí cómo recorrer a nuestros invitados.</p></div></div><Select aria-label="Ordenar invitados" className="min-w-0 w-full sm:w-64" disabled={orderLoadedFor !== orderStorageKey} value={sortMode} onChange={(event) => setSortMode(event.target.value as GuestSortMode)}><option value="last_name">Apellido · A a Z</option><option value="first_name">Nombre · A a Z</option><option value="group">Familia / grupo · A a Z</option><option value="group_type">Tipo de grupo · orden personalizado</option></Select></div>
        {sortMode === "group_type" ? <details className="mt-4 rounded-xl bg-[var(--cream)] p-3"><summary className="cursor-pointer text-sm font-medium">Cambiar prioridad de grupos</summary><p className="mt-2 text-xs leading-5 text-[var(--muted)]">Subí o bajá cada tipo. El tipo se elige al crear la familia o grupo. Padrinos y Madrinas tienen secciones propias. Dentro de cada sección, los grupos se ordenan por nombre y las personas por apellido.</p><ol className="mt-3 space-y-2">{groupOrder.map((key, index) => <li key={key} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-white px-3 py-1"><span className="text-sm"><span className="mr-2 text-[var(--muted)]">{index + 1}.</span>{GROUP_TYPE_LABELS[key]}</span><div className="flex shrink-0 gap-1"><Button variant="ghost" size="sm" aria-label={`Subir ${GROUP_TYPE_LABELS[key]}`} disabled={index === 0} onClick={() => moveGroupType(index, -1)}><ArrowUp size={16} /></Button><Button variant="ghost" size="sm" aria-label={`Bajar ${GROUP_TYPE_LABELS[key]}`} disabled={index === groupOrder.length - 1} onClick={() => moveGroupType(index, 1)}><ArrowDown size={16} /></Button></div></li>)}</ol><button className="mt-3 min-h-10 text-xs font-semibold text-[var(--moss)]" onClick={() => setGroupOrder([...DEFAULT_GROUP_ORDER])}>Restablecer orden sugerido</button></details> : null}
        <p role="status" className="mt-3 text-xs leading-5 text-[var(--muted)]">{sortMode === "group_type" ? `Prioridad: ${groupOrder.map((key) => GROUP_TYPE_LABELS[key]).join(" → ")}. ` : ""}El orden se recuerda en este navegador.</p>
      </Card>
      <Card className="min-w-0 space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1 rounded-xl bg-[var(--cream)] p-1" role="group" aria-label="Vista de invitados">
            <Button size="sm" variant={view === "list" ? "secondary" : "ghost"} aria-pressed={view === "list"} onClick={() => setView("list")}><List size={17} /> Lista</Button>
            <Button size="sm" variant={view === "grid" ? "secondary" : "ghost"} aria-pressed={view === "grid"} onClick={() => setView("grid")}><LayoutGrid size={17} /> Cuadrícula</Button>
          </div>
          <Button variant="secondary" disabled={saving || loading || !!error || !guests.length} onClick={() => { setSelecting(!selecting); setSelected([]); setBulkError(""); }}><ListChecks size={17} /> {selecting ? "Cancelar selección" : "Seleccionar invitados"}</Button>
        </div>
        {selecting ? <div className="space-y-3 border-t border-[var(--line)] pt-3">
          <p className="text-sm text-[var(--muted)]">Marcá las personas y elegí a qué evento invitarlas o desinvitarlas. La selección se conserva al cambiar de vista, filtros o al aplicar una acción.</p>
          <div className="flex flex-wrap items-center gap-2">
            <span role="status" className="text-sm font-semibold">{selected.length} seleccionados</span>
            <Button size="sm" variant="ghost" disabled={saving || !visible.length} onClick={() => setSelected((current) => [...new Set([...current, ...visible.map((guest) => guest.id)])])}>Seleccionar visibles</Button>
            <Button size="sm" variant="ghost" disabled={saving || !selected.length} onClick={() => setSelected([])}>Limpiar selección</Button>
            {saving ? <Loader2 size={16} className="animate-spin" aria-label="Guardando cambios" /> : null}
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {(["civil", "church", "party"] as EventKey[]).map((type) => (
              <div key={type} className="space-y-2 rounded-xl border border-[var(--line)] p-3">
                <h3 className="text-sm font-semibold">{EVENT_LABELS[type]}</h3>
                <Button className="w-full" size="sm" disabled={saving || loading || !!error || !selected.length} onClick={() => void changeSelectedInvitations(type, true)}><CheckCircle2 size={16} /> Invitar</Button>
                <Button className="w-full" size="sm" variant="danger" disabled={saving || loading || !!error || !selected.length} onClick={() => void changeSelectedInvitations(type, false)}>Desinvitar</Button>
              </div>
            ))}
          </div>
          {bulkError ? <p role="alert" className="text-sm text-[var(--burgundy)]">{bulkError}</p> : null}
        </div> : null}
      </Card>
      {loading ? <div role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-[var(--muted)]"><Loader2 size={18} className="animate-spin" /> Actualizando nuestra lista…</div> : error ? null : visible.length ? <>
        <div className={view === "grid" ? "grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" : "grid min-w-0 grid-cols-1 gap-3 md:hidden"}>{visible.map((guest, index) => <Fragment key={guest.id}>{sortMode === "group_type" && (index === 0 || guestGroupType(visible[index - 1], groupById) !== guestGroupType(guest, groupById)) ? <h2 className="col-span-full mt-3 border-b border-[var(--line)] pb-2 font-serif text-2xl">{GROUP_TYPE_LABELS[guestGroupType(guest, groupById)]}</h2> : null}<Card className={`min-w-0 p-4 ${selecting && selected.includes(guest.id) ? "ring-2 ring-[var(--moss)]" : ""}`}><div className="flex items-start justify-between gap-3">{guestCheckbox(guest)}<div className="min-w-0 flex-1"><h2 className="break-words font-serif text-xl">{guest.first_name} {guest.last_name}</h2><p className="mt-1 break-words text-xs text-[var(--muted)]">{groupById.get(guest.group_id || "")?.name || "Sin grupo"} · {sideName(guest.relationship_side)}</p></div><Button className="min-h-11 shrink-0" variant="ghost" size="sm" disabled={selecting || saving} onClick={() => openEdit(guest)} aria-label={`Editar ${guest.first_name} ${guest.last_name}`}><Pencil size={16} /></Button></div>
          <div className="mt-3 grid grid-cols-1 gap-2">{(["civil", "church", "party"] as EventKey[]).map((type) => <div key={type} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--cream)] px-3 py-2"><span className="text-xs font-medium">{EVENT_LABELS[type]}</span>{eventBadge(guest.id, type)}</div>)}</div>
          <div className="mt-3 flex flex-wrap gap-2">{guest.is_child ? <StatusBadge tone="moss">Niño / menor</StatusBadge> : null}{guest.dietary_notes ? <StatusBadge tone="burgundy">Atención a la alimentación</StatusBadge> : null}</div>
          {guest.dietary_notes ? <p className="mt-2 break-words text-xs leading-5 text-[var(--burgundy)]">{guest.dietary_notes}</p> : null}<p className="mt-2 break-words text-xs text-[var(--muted)]">{guest.phone || guest.email || "Contacto sin cargar"}</p>
        </Card></Fragment>)}</div>
        <Card className={view === "list" ? "hidden overflow-hidden md:block" : "hidden"}><div className="overflow-x-auto"><table className="w-full min-w-[800px] border-collapse text-left text-sm"><thead className="bg-[var(--cream-2)] text-xs uppercase tracking-[0.08em] text-[var(--muted)]"><tr><th className="px-4 py-3">Invitado</th><th className="px-4 py-3">Familia / grupo</th><th className="px-4 py-3">Civil</th><th className="px-4 py-3">Iglesia</th><th className="px-4 py-3">Fiesta</th><th className="px-4 py-3">Vínculo</th><th className="px-4 py-3">Acciones</th></tr></thead><tbody className="divide-y divide-[var(--line)]">{visible.map((guest, index) => <Fragment key={guest.id}>{sortMode === "group_type" && (index === 0 || guestGroupType(visible[index - 1], groupById) !== guestGroupType(guest, groupById)) ? <tr className="bg-[var(--moss-soft)]"><th scope="rowgroup" colSpan={7} className="px-4 py-3 font-serif text-lg text-[var(--moss-dark)]">{GROUP_TYPE_LABELS[guestGroupType(guest, groupById)]}</th></tr> : null}<tr className={selecting && selected.includes(guest.id) ? "bg-[var(--moss-soft)]" : "hover:bg-[var(--cream)]/60"}><td className="max-w-64 px-4 py-3"><div className="flex flex-wrap items-center gap-2">{guestCheckbox(guest)}<span className="break-words font-medium">{guest.first_name} {guest.last_name}</span>{guest.is_child ? <Baby size={15} aria-label="Niño / menor" className="text-[var(--moss)]" /> : null}</div><p className="mt-1 break-words text-xs text-[var(--muted)]">{guest.phone || guest.email || "Contacto sin cargar"}</p>{guest.dietary_notes ? <p className="mt-1 break-words text-xs text-[var(--burgundy)]">{guest.dietary_notes}</p> : null}</td><td className="max-w-48 break-words px-4 py-3 text-xs text-[var(--muted)]">{groupById.get(guest.group_id || "")?.name || "Sin grupo"}</td>{(["civil", "church", "party"] as EventKey[]).map((type) => <td key={type} className="px-4 py-3">{eventBadge(guest.id, type)}</td>)}<td className="px-4 py-3 text-xs text-[var(--muted)]">{sideName(guest.relationship_side)}</td><td className="px-4 py-3"><Button className="min-h-11" variant="ghost" size="sm" disabled={selecting || saving} onClick={() => openEdit(guest)} aria-label={`Editar ${guest.first_name} ${guest.last_name}`}><Pencil size={15} /></Button></td></tr></Fragment>)}</tbody></table></div></Card>
      </> : <EmptyState icon={Users} title={guests.length ? "No hay invitados con estos filtros" : "Nuestra lista empieza acá"} description={guests.length ? "Probá otra respuesta, evento o grupo." : "Agregá a las personas con las que queremos compartir el gran día."} action={<Button onClick={openNew}><Plus size={16} /> Agregar invitado</Button>} />}

      <Modal open={modalOpen && !groupModalOpen} onClose={() => { if (!saving) setModalOpen(false); }} title={editing ? "Editar invitado" : "Nuevo invitado"} description="La asistencia se maneja de manera independiente para civil, iglesia y fiesta." size="lg">
        <form onSubmit={saveGuest} className="grid min-w-0 gap-5">
          {formError ? <p role="alert" className="rounded-xl bg-[var(--burgundy-soft)] p-3 text-sm text-[var(--burgundy)]">{formError}</p> : null}
          <fieldset disabled={saving} className="grid min-w-0 gap-5">
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Nombre"><Input required value={draft.first_name} onChange={(e) => setDraft({ ...draft, first_name: e.target.value })} /></Field><Field label="Apellido"><Input required value={draft.last_name} onChange={(e) => setDraft({ ...draft, last_name: e.target.value })} /></Field></div>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"><Field label="Familia / grupo"><Select className="min-w-0 w-full" value={draft.group_id} onChange={(e) => setDraft({ ...draft, group_id: e.target.value })}><option value="">Sin grupo</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</Select></Field><Button type="button" variant="secondary" onClick={() => { setGroupError(""); setGroupModalOpen(true); }}><Plus size={16} /> Nuevo grupo</Button></div>
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Teléfono"><Input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} /></Field><Field label="Email"><Input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} /></Field></div>
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Vínculo principal"><Select value={draft.relationship_side} onChange={(e) => setDraft({ ...draft, relationship_side: e.target.value })}><option value="both">Ambos</option><option value="agustin">Agustín</option><option value="agustina">Agustina</option></Select></Field><label className="flex h-10 items-center gap-2 self-end rounded-xl border border-[var(--line)] bg-white px-3 text-sm"><input type="checkbox" checked={draft.is_child} onChange={(e) => setDraft({ ...draft, is_child: e.target.checked })} /> Es menor / niño</label></div>

          <div>
            <h3 className="mb-3 text-sm font-semibold">Invitación y confirmación</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              {(["civil", "church", "party"] as EventKey[]).map((type) => (
                <div key={type} className="rounded-2xl border border-[var(--line)] bg-white p-4">
                  <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={inviteDraft[type].invited} onChange={(e) => setInviteDraft({ ...inviteDraft, [type]: { ...inviteDraft[type], invited: e.target.checked } })} /> {EVENT_LABELS[type]}</label>
                  <div className="mt-3"><Select aria-label={`Confirmación ${EVENT_LABELS[type]}`} disabled={!inviteDraft[type].invited} className="w-full" value={inviteDraft[type].rsvp} onChange={(e) => setInviteDraft({ ...inviteDraft, [type]: { ...inviteDraft[type], rsvp: e.target.value as InviteDraft[EventKey]["rsvp"] } })}><option value="pending">Pendiente</option><option value="confirmed">Confirmado</option><option value="declined">No asiste</option></Select></div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2"><Field label="Alimentación / alergias"><Textarea value={draft.dietary_notes} onChange={(e) => setDraft({ ...draft, dietary_notes: e.target.value })} placeholder="Vegetariano, celiaquía, alergias..." /></Field><Field label="Notas"><Textarea value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></Field></div>
          <div className="flex flex-wrap justify-between gap-2"><div>{editing ? <Button type="button" variant="danger" onClick={() => void removeGuest(editing)}><Trash2 size={15} />Eliminar</Button> : null}</div><div className="flex gap-2"><Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancelar</Button><Button type="submit" disabled={saving}>{saving ? <Loader2 size={16} className="animate-spin" /> : null} Guardar invitado</Button></div></div>
          </fieldset>
        </form>
      </Modal>

      <Modal open={deleteAllOpen} onClose={() => { if (!saving) setDeleteAllOpen(false); }} title="¿Eliminar todos los invitados?" size="sm">
        <form className="grid gap-4" onSubmit={(event) => { event.preventDefault(); void removeAllGuests(); }}>
          <p className="text-sm text-[var(--burgundy)]">Se eliminarán permanentemente los invitados del Civil, Iglesia y Fiesta, sin importar los filtros activos, junto con sus confirmaciones y asignaciones vinculadas. Esta acción no se puede deshacer. Exportá el Excel antes si necesitás conservar una copia.</p>
          {deleteAllError ? <p role="alert" className="text-sm text-[var(--burgundy)]">{deleteAllError}</p> : null}
          <Field label="Escribí ELIMINAR para confirmar"><Input autoComplete="off" disabled={saving} value={deleteAllText} onChange={(event) => setDeleteAllText(event.target.value)} placeholder="ELIMINAR" /></Field>
          <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="secondary" disabled={saving} onClick={() => setDeleteAllOpen(false)}>Cancelar</Button><Button type="submit" variant="danger" disabled={saving || deleteAllText !== "ELIMINAR"}>{saving ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />} Eliminar todos</Button></div>
        </form>
      </Modal>

      <Modal open={groupModalOpen} onClose={() => { if (!groupSaving) setGroupModalOpen(false); }} title="Nueva familia o grupo" size="sm">
        <form onSubmit={saveGroup} className="grid gap-4">{groupError ? <p role="alert" className="rounded-xl bg-[var(--burgundy-soft)] p-3 text-sm text-[var(--burgundy)]">{groupError}</p> : null}<fieldset disabled={groupSaving} className="grid min-w-0 gap-4"><Field label="Nombre"><Input required value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="Ej. Familia Pérez" /></Field><Field label="Tipo"><Select value={groupType} onChange={(e) => setGroupType(e.target.value)}><option value="family">Familia</option><option value="couple">Pareja</option><option value="friends">Amigos</option><option value="other">Otro</option></Select></Field><div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setGroupModalOpen(false)}>Cancelar</Button><Button type="submit" disabled={groupSaving}>{groupSaving ? <Loader2 size={15} className="animate-spin" /> : null}Crear grupo</Button></div></fieldset></form>
      </Modal>
    </div>
  );
}
