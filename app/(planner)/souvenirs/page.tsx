"use client";

import { Gift, Users, Package, Plus, Pencil, Trash2, Loader2, Search, LayoutGrid, List } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/planner/page-header";
import { useWedding } from "@/components/planner/wedding-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { createClient } from "@/lib/supabase/client";
import type { Guest, GuestInvitation } from "@/lib/types";

type Group = { id: string; name: string };
type Member = { guest_id: string; group_id: string };
type Item = { id: string; name: string; kind: string; distribution: "group" | "person" | "selected"; recipient_ids: string[]; units: number; extra: number; ordered: number; unit_price: number | null; notes: string };
const blankItem: Omit<Item, "id"> = { name: "", kind: "Souvenir", distribution: "group", recipient_ids: [], units: 1, extra: 0, ordered: 0, unit_price: null, notes: "" };
const fullName = (g: Guest) => [g.first_name, g.last_name].join(" ");
const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

function NotePreview({note}:{note:string|null}){
  const value=(note||"").trim();
  if(!value)return null;
  let href:string|null=null;
  if(/^https?:\/\/\S+$/i.test(value)){
    try{const url=new URL(value);if(url.protocol==="https:"||url.protocol==="http:")href=url.href;}catch{}
  }
  // Keep an explicit preview length as well as CSS clipping so even very long URLs
  // cannot influence a grid column's intrinsic width.
  const singleLine=value.replace(/\s+/g," ");
  const chars=Array.from(singleLine);
  const preview=chars.length>72?chars.slice(0,71).join("")+"…":singleLine;
  const classes="block w-full min-w-0 max-w-full truncate text-sm leading-5";
  const style={whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"} as const;
  return <div className="w-full min-w-0 max-w-full overflow-hidden" style={{contain:"inline-size"}}>
    {href?<a href={href} target="_blank" rel="noopener noreferrer" title={value} aria-label={"Abrir enlace: "+value} className={classes+" text-[var(--moss-dark)] underline hover:brightness-75"} style={style}>{preview}</a>:<p title={value} className={classes+" text-[var(--muted)]"} style={style}>{preview}</p>}
  </div>;
}

export default function GiftsPage() {
  const { wedding } = useWedding();
  const [guests, setGuests] = useState<Guest[]>([]);
  const [invitations, setInvitations] = useState<GuestInvitation[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [includeDeclined, setIncludeDeclined] = useState(true);
  const [query, setQuery] = useState("");
  const [guestView, setGuestView] = useState<"list" | "grid">("list");
  const [groupFilter, setGroupFilter] = useState("none");
  const [selected, setSelected] = useState<string[]>([]);
  const [target, setTarget] = useState("");
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupingIds, setGroupingIds] = useState<string[]>([]);
  const [groupEditing, setGroupEditing] = useState<string | null>(null);
  const [groupName, setGroupName] = useState("");
  const [itemOpen, setItemOpen] = useState(false);
  const [itemEditing, setItemEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState(blankItem);
  const [recipientQuery,setRecipientQuery]=useState("");
  const [formError, setFormError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const db = createClient();
      const [g, i, gr, m, it] = await Promise.all([
        db.from("guests").select("*").eq("wedding_id", wedding.id).order("last_name").order("first_name"),
        db.from("guest_invitations").select("*").eq("wedding_id", wedding.id).eq("event_type", "party").eq("invited", true),
        db.from("gift_groups").select("id,name").eq("wedding_id", wedding.id).order("name"),
        db.from("gift_group_members").select("guest_id,group_id").eq("wedding_id", wedding.id),
        db.from("gift_items").select("*").eq("wedding_id", wedding.id).order("name"),
      ]);
      if ([g,i,gr,m,it].some(r => r.error)) throw new Error("load");
      setGuests((g.data || []) as Guest[]); setInvitations((i.data || []) as GuestInvitation[]);
      setGroups((gr.data || []) as Group[]); setMembers((m.data || []) as Member[]); setItems((it.data || []) as Item[]);
    } catch { setError("No pudimos cargar los detalles. Reintentá."); }
    finally { setLoading(false); }
  }, [wedding.id]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  const invitationMap = useMemo(() => new Map(invitations.map(i => [i.guest_id, i])), [invitations]);
  const party = useMemo(() => guests.filter(g => invitationMap.has(g.id)), [guests, invitationMap]);
  const active = party.filter(g => includeDeclined || invitationMap.get(g.id)?.rsvp !== "declined");
  const memberMap = useMemo(() => new Map(members.map(m => [m.guest_id, m.group_id])), [members]);
  const groupMap = useMemo(() => new Map(groups.map(g => [g.id,g.name])), [groups]);
  const ungrouped = active.filter(g => !memberMap.has(g.id));
  const activeGroups = new Set(active.map(g => memberMap.get(g.id)).filter(Boolean)).size;
  const deliveryCount = activeGroups + ungrouped.length;
  const groupedPartyCount = party.filter(g => memberMap.has(g.id)).length;
  const visible = party.filter(g => normalize(fullName(g) + " " + (groupMap.get(memberMap.get(g.id) || "") || "")).includes(normalize(query)) &&
    (groupFilter === "all" || (groupFilter === "none" ? !memberMap.has(g.id) : groupFilter === "grouped" ? memberMap.has(g.id) : memberMap.get(g.id) === groupFilter)));
  const busy = saving || loading || !!error;
  const activeIds=new Set(active.map(g=>g.id));
  const guestById=new Map(guests.map(g=>[g.id,g]));
  const recipientCount=(item:Pick<Item,"recipient_ids">)=>item.recipient_ids.filter(id=>activeIds.has(id)).length;
  const needed = (item: Pick<Item, "distribution" | "units" | "extra" | "recipient_ids">) => (item.distribution === "group" ? deliveryCount : item.distribution==="selected"?recipientCount(item):active.length) * item.units + item.extra;

  const money = (value: number) => new Intl.NumberFormat("es-AR", { style: "currency", currency: wedding.currency || "ARS", currencyDisplay: "narrowSymbol", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
  const estimated = (item: Pick<Item, "distribution" | "units" | "extra" | "unit_price" | "recipient_ids">) => item.unit_price === null ? null : Math.round(needed(item) * item.unit_price * 100) / 100;
  const totalEstimated = items.reduce((sum, item) => sum + (estimated(item) ?? 0), 0);
  const unpricedCount = items.filter(item => item.unit_price === null).length;

  function editGroup(group?: Group) {
    setGroupingIds([]); setGroupEditing(group?.id || null); setGroupName(group?.name || ""); setFormError(""); setGroupOpen(true);
  }
  function groupSelected() {
    if (busy || !selected.length) return;
    const people = selected.map(id => party.find(g => g.id === id)).filter((g): g is Guest => !!g);
    if (!people.length) return;
    if (people.some(g => memberMap.has(g.id)) && !confirm("Algunos invitados ya pertenecen a un grupo. ¿Moverlos al nuevo grupo?")) return;
    const names = people.map(g => g.first_name.trim()).filter(Boolean);
    const suggested = names.length > 1 ? names.slice(0,-1).join(", ") + " y " + names[names.length-1] : names[0] || "Nuevo grupo";
    setGroupingIds(people.map(g=>g.id)); setGroupEditing(null);
    setGroupName(suggested.length > 120 ? suggested.slice(0,119).trimEnd()+"…" : suggested);
    setFormError(""); setGroupOpen(true);
  }
  function editItem(item?: Item, personalized=false) {
    setRecipientQuery("");
    setItemEditing(item?.id || null); setDraft(item ? { name: item.name, kind: item.kind, distribution: item.distribution, recipient_ids:item.recipient_ids||[], units: item.units, extra: item.extra, ordered: item.ordered, unit_price: item.unit_price, notes: item.notes } : {...blankItem,...(personalized?{distribution:"selected" as const,kind:"Regalo"}:{})});
    setFormError(""); setItemOpen(true);
  }
  async function saveGroup(e: React.FormEvent) {
    e.preventDefault(); if (busy || !groupName.trim()) return;
    setSaving(true); setFormError("");
    try {
      const db = createClient();
      if (groupingIds.length && !groupEditing) {
        const r = await db.rpc("create_gift_delivery_group", { p_wedding_id: wedding.id, p_name: groupName.trim(), p_guest_ids: groupingIds });
        if (r.error || !r.data) throw new Error("grouping");
        setGroupingIds([]); setSelected([]); setTarget(""); setGroupOpen(false);
        setNotice("Grupo creado con sus integrantes."); await load(); return;
      }
      const values = { wedding_id: wedding.id, name: groupName.trim() };
      const result = groupEditing ? await db.from("gift_groups").update(values).eq("wedding_id", wedding.id).eq("id",groupEditing).select("id").single() : await db.from("gift_groups").insert(values).select("id").single();
      if (result.error || !result.data) throw new Error("group");
      setTarget(result.data.id); setGroupOpen(false); setNotice(groupEditing ? "Nombre del grupo actualizado." : "Grupo guardado. Podés agregar integrantes desde la selección."); await load();
    } catch { setFormError("No se pudo guardar el grupo."); }
    finally { setSaving(false); }
  }
  async function saveItem(e: React.FormEvent) {
    e.preventDefault(); if (busy || !draft.name.trim()) return;
    if(draft.distribution==="selected"&&(!draft.recipient_ids.length||draft.recipient_ids.some(id=>!invitationMap.has(id)))){setFormError("Elegí al menos un invitado a la Fiesta y quitá los destinatarios que ya no están invitados.");return;}
    if (![draft.units,draft.extra,draft.ordered].every(Number.isInteger) || draft.units < 1 || draft.units > 10000 || draft.extra < 0 || draft.extra > 100000 || draft.ordered < 0 || draft.ordered > 100000) {setFormError("Revisá las cantidades ingresadas."); return;}
    if (draft.unit_price !== null && (!Number.isFinite(draft.unit_price) || draft.unit_price < 0 || draft.unit_price > 999999999999.99 || Math.abs(draft.unit_price * 100 - Math.round(draft.unit_price * 100)) > 0.001)) {setFormError("Ingresá un precio válido, con hasta dos decimales."); return;}
    setSaving(true); setFormError("");
    try {
      const db = createClient(); const values = {...draft, recipient_ids:draft.distribution==="selected"?draft.recipient_ids:[], name:draft.name.trim(), wedding_id:wedding.id};
      const r = itemEditing ? await db.from("gift_items").update(values).eq("wedding_id",wedding.id).eq("id",itemEditing).select("id").single() : await db.from("gift_items").insert(values).select("id").single();
      if (r.error || !r.data) throw new Error("item");
      setItemOpen(false); setNotice("Detalle guardado."); await load();
    } catch {setFormError("No se pudo guardar el detalle.");}
    finally {setSaving(false);}
  }
  async function assign(remove = false) {
    if (busy || !selected.length || (!remove && !groupMap.has(target))) return;
    const ids = party.filter(g => selected.includes(g.id)).map(g => g.id);
    if (!ids.length) return;
    setSaving(true); setNotice("");
    try {
      const db = createClient();
      const r = remove ? await db.from("gift_group_members").delete().eq("wedding_id",wedding.id).in("guest_id",ids) : await db.from("gift_group_members").upsert(ids.map(id=>({guest_id:id,wedding_id:wedding.id,group_id:target})),{onConflict:"guest_id"}).select("guest_id");
      if (r.error || (!remove && r.data?.length !== ids.length)) throw new Error("assign");
      setSelected([]); setNotice(remove ? "Integrantes desvinculados del grupo." : "Integrantes asignados al grupo."); await load();
    } catch {setNotice("No pudimos actualizar los grupos. Revisá e intentá nuevamente."); await load();}
    finally {setSaving(false);}
  }
  async function removeRecord(table:"gift_groups"|"gift_items",id:string,name:string) {
    if (busy || !confirm(`¿Eliminar "${name}"? ${table==="gift_groups"?"Sus integrantes quedarán sin agrupar. No se eliminarán invitados.":""}`)) return;
    setSaving(true);
    try {
      const r=await createClient().from(table).delete().eq("wedding_id",wedding.id).eq("id",id).select("id").single();
      if(r.error) throw new Error("delete");
      if(table==="gift_groups"){if(target===id)setTarget("");if(groupFilter===id)setGroupFilter("none");}
      setNotice("Eliminado correctamente."); await load();
    } catch {setNotice("No se pudo eliminar. Reintentá.");}
    finally{setSaving(false);}
  }
  return <div className="min-w-0 space-y-5">
    <PageHeader eyebrow="Pequeños recuerdos de un gran día" title="Souvenirs y regalos" description="Organizá los detalles de la Fiesta por familia, persona o invitados específicos." actions={<Button disabled={busy} onClick={()=>editItem()}><Plus size={16}/> Nuevo detalle</Button>}/>
    <Card className="bg-[var(--ink)] p-5 text-white"><div className="flex items-center gap-3"><Gift size={26}/><div><p className="text-xs text-white/70">Planificación de entregas</p><h2 className="font-serif text-2xl">Un recuerdo para cada historia</h2></div></div><label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={includeDeclined} onChange={e=>setIncludeDeclined(e.target.checked)}/> Contar también a quienes no asistirán</label><p className="mt-2 text-xs text-white/70">Por defecto se cuentan todos los invitados a la Fiesta. Los invitados sin grupo cuentan como una entrega individual provisional.</p></Card>
    {loading ? <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="animate-spin" size={16}/> Actualizando…</p> : null}
    {error ? <Card className="p-4"><p role="alert">{error}</p><Button onClick={()=>void load()}>Reintentar</Button></Card> : null}
    {notice ? <p role="status" className="rounded-xl bg-[var(--moss-soft)] p-3 text-sm">{notice}</p> : null}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[{label:"Invitados contabilizados",value:active.length},{label:"Grupos con invitados",value:activeGroups},{label:"Sin agrupar",value:ungrouped.length},{label:"Entregas por grupo",value:deliveryCount}].map(s=><Card key={s.label} className="p-4"><p className="text-xs text-[var(--muted)]">{s.label}</p><p className="mt-2 text-2xl font-semibold">{loading||error?"—":s.value}</p></Card>)}</div>
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-serif text-2xl"><Package size={20}/> Detalles a preparar</h2><div className="flex flex-wrap gap-2"><Button variant="secondary" disabled={busy} onClick={()=>editItem()}><Plus size={16}/> Agregar</Button><Button disabled={busy} onClick={()=>editItem(undefined,true)}><Gift size={16}/> Regalo personalizado</Button></div></div>
      {items.length>0?<Card className="flex flex-wrap items-center justify-between gap-3 border-[var(--moss)] bg-[var(--moss-soft)] p-4"><div><h3 className="font-semibold">Presupuesto estimado de regalos</h3><p className="mt-1 text-xs text-[var(--muted)]">{unpricedCount>0?`${unpricedCount} de ${items.length} detalles sin precio · total parcial`:"Incluye todos los detalles y unidades extra"}</p></div><div className="text-right"><p className="text-xs text-[var(--muted)]">{wedding.currency || "ARS"}</p><p className="text-2xl font-semibold">{loading||error||unpricedCount===items.length?"—":money(totalEstimated)}</p></div></Card>:null}
      {!items.length && !loading && !error ? <Card className="p-5 text-sm text-[var(--muted)]">Agregá un souvenir, carta o regalo y elegí si se entrega por grupo, por persona o solo a invitados específicos.</Card>:null}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{items.map(item=><Card key={item.id} className="min-w-0 overflow-hidden space-y-3 p-4"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="text-xs text-[var(--muted)]">{item.kind}</p><h3 className="break-words font-serif text-xl">{item.name}</h3></div><div className="flex gap-1"><Button variant="ghost" size="sm" disabled={busy} aria-label={"Editar "+item.name} onClick={()=>editItem(item)}><Pencil size={15}/></Button><Button variant="ghost" size="sm" disabled={busy} aria-label={"Eliminar "+item.name} onClick={()=>void removeRecord("gift_items",item.id,item.name)}><Trash2 size={15}/></Button></div></div><p className="text-sm">{item.units} por {item.distribution==="group"?"grupo":"persona"} · {item.extra} extra{item.distribution==="selected"?` · ${recipientCount(item)} destinatarios contabilizados`:""}</p>{item.distribution==="selected"?<div className="min-w-0 rounded-xl bg-[var(--moss-soft)] p-3"><p className="text-xs font-semibold">Regalo personalizado · {item.recipient_ids.length} destinatarios elegidos</p><details className="mt-1 text-xs"><summary className="cursor-pointer">Ver destinatarios</summary><ul className="mt-2 space-y-1">{item.recipient_ids.map(id=><li key={id} className="break-words">{guestById.has(id)?fullName(guestById.get(id)!):"Invitado eliminado"}{!invitationMap.has(id)?" · Revisar invitación":!activeIds.has(id)?" · No contabilizado":""}</li>)}</ul></details>{item.recipient_ids.some(id=>!invitationMap.has(id))?<p className="mt-1 text-xs text-[var(--burgundy)]">Revisá los destinatarios que ya no están invitados.</p>:null}</div>:null}<div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--cream)] p-3 text-center">{[{label:"Necesarios",value:needed(item)},{label:"Encargados",value:item.ordered},{label:"Por encargar",value:Math.max(0,needed(item)-item.ordered)}].map(x=><div key={x.label}><p className="text-xs text-[var(--muted)]">{x.label}</p><p className="font-semibold text-xl">{loading||error?"—":x.value}</p></div>)}</div><div className="space-y-2 rounded-xl border border-[var(--line)] p-3"><div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="text-[var(--muted)]">Precio unitario ({wedding.currency || "ARS"})</span><span className="font-medium">{item.unit_price===null?"Sin cargar":money(item.unit_price)}</span></div><div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-2"><span className="text-sm font-medium">Total estimado</span><span className="text-lg font-semibold text-[var(--moss-dark)]">{loading||error||item.unit_price===null?"—":money(estimated(item) ?? 0)}</span></div>{item.unit_price===null?<Button size="sm" variant="secondary" disabled={busy} className="w-full" onClick={()=>editItem(item)}>Cargar precio</Button>:null}</div><NotePreview note={item.notes}/></Card>)}</div>
    </section>
    <section className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-serif text-2xl"><Users size={20}/> Grupos de entrega</h2><Button variant="secondary" disabled={busy} onClick={()=>editGroup()}><Plus size={16}/> Nuevo grupo</Button></div><p className="text-sm text-[var(--muted)]">Estos grupos no modifican las categorías de Invitados. Una persona puede pertenecer a un solo grupo de entrega.</p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{groups.map(group=>{const people=party.filter(g=>memberMap.get(g.id)===group.id);return <Card key={group.id} className="p-4"><div className="flex justify-between gap-2"><div><h3 className="break-words font-serif text-lg">{group.name}</h3><p className="text-xs text-[var(--muted)]">{people.length} invitados a la Fiesta</p></div><div className="flex gap-1"><Button size="sm" variant="ghost" disabled={busy} aria-label={"Editar "+group.name} onClick={()=>editGroup(group)}><Pencil size={15}/></Button><Button size="sm" variant="ghost" disabled={busy} aria-label={"Eliminar "+group.name} onClick={()=>void removeRecord("gift_groups",group.id,group.name)}><Trash2 size={15}/></Button></div></div><div className="mt-3 space-y-1 text-sm">{people.length?people.map(g=><p key={g.id}>{fullName(g)} {invitationMap.get(g.id)?.rsvp==="declined"?<span className="text-[var(--muted)]">(No asiste)</span>:null}</p>):<p className="text-[var(--muted)]">Sin integrantes invitados actualmente.</p>}</div><Button size="sm" variant="ghost" className="mt-2" onClick={()=>{setGroupFilter(group.id);setTarget(group.id);}}>Ver integrantes</Button></Card>})}</div>
      <Card className="space-y-3 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">Agrupar invitados</h3><div role="group" aria-label="Vista de invitados" className="flex gap-1 rounded-xl bg-[var(--cream)] p-1"><Button size="sm" variant={guestView==="list"?"secondary":"ghost"} aria-pressed={guestView==="list"} onClick={()=>setGuestView("list")}><List size={16}/> Lista</Button><Button size="sm" variant={guestView==="grid"?"secondary":"ghost"} aria-pressed={guestView==="grid"} onClick={()=>setGuestView("grid")}><LayoutGrid size={16}/> Cuadrícula</Button></div></div><div className="grid gap-2 sm:grid-cols-2"><div className="relative"><Search size={16} className="absolute left-3 top-3"/><Input className="w-full pl-9" placeholder="Buscar por nombre o grupo" value={query} onChange={e=>setQuery(e.target.value)}/></div><Select aria-label="Filtrar invitados por grupo" className="w-full" value={groupFilter} onChange={e=>setGroupFilter(e.target.value)}><option value="none">Sin agrupar ({party.length-groupedPartyCount})</option><option value="grouped">Agrupados ({groupedPartyCount})</option><option value="all">Todos los invitados ({party.length})</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</Select></div>
      <p className="text-xs text-[var(--muted)]">Seleccioná una o más personas. Al agruparlas dejarán de aparecer en la vista Sin agrupar. También podés crear un grupo de una sola persona.</p>
      <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-medium">{selected.length} seleccionados</span><Button variant="ghost" size="sm" disabled={busy||!visible.length} onClick={()=>setSelected(old=>[...new Set([...old,...visible.map(g=>g.id)])])}>Seleccionar visibles</Button><Button variant="ghost" size="sm" disabled={busy||!selected.length} onClick={()=>setSelected([])}>Limpiar selección</Button></div>
      <div className="flex flex-wrap gap-2"><Button disabled={busy||!selected.length} onClick={groupSelected}><Users size={16}/> Agrupar</Button><Button variant="secondary" disabled={busy||!selected.length} onClick={()=>void assign(true)}>Quitar del grupo</Button></div>
      {groups.length>0?<details className="rounded-xl border border-[var(--line)] p-3"><summary className="cursor-pointer text-sm font-medium">Agregar a un grupo existente</summary><div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"><Select aria-label="Grupo de destino" value={target} onChange={e=>setTarget(e.target.value)}><option value="">Elegir grupo</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</Select><Button variant="secondary" disabled={busy||!selected.length||!target} onClick={()=>void assign()}>Agregar al grupo</Button></div></details>:null}
      <div className={guestView==="grid"?"grid max-h-[36rem] grid-cols-2 items-stretch gap-2 overflow-y-auto p-1 sm:grid-cols-3 xl:grid-cols-4":"max-h-96 divide-y divide-[var(--line)] overflow-y-auto rounded-xl border border-[var(--line)]"}>
        {visible.map(g=>{
          const checked=selected.includes(g.id);
          const groupName=groupMap.get(memberMap.get(g.id)||"");
          const grouped=memberMap.has(g.id);
          const declined=invitationMap.get(g.id)?.rsvp==="declined";
          return <label key={g.id} className={guestView==="grid" ? `flex min-w-0 cursor-pointer flex-col gap-2 rounded-xl border p-3 transition ${checked?"border-[var(--moss)] bg-[var(--moss-soft)] ring-1 ring-[var(--moss)]":grouped?"border-emerald-300 bg-emerald-50":"border-[var(--line)] bg-white hover:bg-[var(--cream)]"}` : `flex cursor-pointer items-center gap-3 px-3 py-3 ${checked?"bg-[var(--moss-soft)]":grouped?"bg-emerald-50":""}`}>
            <div className={guestView==="grid"?"flex w-full items-center justify-between gap-2":"flex shrink-0 items-center"}>
              <input type="checkbox" aria-label={"Seleccionar a "+fullName(g)} className="h-5 w-5 shrink-0 accent-[var(--moss)]" disabled={busy} checked={checked} onChange={e=>setSelected(old=>e.target.checked?[...new Set([...old,g.id])]:old.filter(id=>id!==g.id))}/>
              {guestView==="grid"?<span className="text-[var(--moss)]"><Users size={17} aria-hidden="true"/></span>:null}
            </div>
            <div className="min-w-0"><p className="break-words text-sm font-medium">{fullName(g)}</p><p className="mt-1 break-words text-xs text-[var(--muted)]">{groupName||"Sin agrupar"}{declined?" · No asiste":""}</p>{grouped?<span className="mt-2 inline-flex items-center rounded-full bg-emerald-100 px-2 py-1 text-[10px] font-semibold text-emerald-800">Agrupado</span>:null}</div>
          </label>;
        })}
        {!visible.length?<p className="col-span-full p-4 text-sm text-[var(--muted)]">{!loading && !error && !query.trim() && groupFilter==="none" && party.length>0 && groupedPartyCount===party.length?"¡Todos los invitados a la Fiesta están agrupados!":"No hay invitados con este filtro."}</p>:null}
      </div>
      <Link href="/invitados" className="text-sm text-[var(--moss)] underline">Ir a la lista general de invitados</Link></Card>
    </section>
    <Modal open={groupOpen} onClose={()=>{if(!saving)setGroupOpen(false);}} title={groupEditing?"Editar nombre del grupo":groupingIds.length?"Agrupar invitados":"Nuevo grupo de entrega"} size="sm"><form className="space-y-4" onSubmit={saveGroup}>{formError?<p role="alert" className="text-sm text-red-600">{formError}</p>:null}{groupingIds.length?<p className="text-sm text-[var(--muted)]">{groupingIds.length} integrantes · Podés cambiar el nombre sugerido ahora o más adelante.</p>:null}<Field label="Nombre del grupo"><Input required maxLength={120} value={groupName} onChange={e=>setGroupName(e.target.value)} placeholder="Ej. Familia Pérez"/></Field><Button type="submit" disabled={busy||!groupName.trim()} className="w-full">{groupingIds.length?"Agrupar":"Guardar grupo"}</Button></form></Modal>
    <Modal open={itemOpen} onClose={()=>{if(!saving)setItemOpen(false);}} title={itemEditing?"Editar detalle":"Nuevo detalle"} size="sm"><form className="space-y-4" onSubmit={saveItem}>{formError?<p role="alert" className="text-sm text-red-600">{formError}</p>:null}<Field label="Nombre"><Input required maxLength={120} value={draft.name} onChange={e=>setDraft(d=>({...d,name:e.target.value}))}/></Field><Field label="Tipo"><Select value={draft.kind} onChange={e=>setDraft(d=>({...d,kind:e.target.value}))}>{["Souvenir","Carta","Detalle","Regalo","Otro"].map(k=><option key={k}>{k}</option>)}</Select></Field><Field label="Entrega"><Select value={draft.distribution} onChange={e=>setDraft(d=>({...d,distribution:e.target.value as Item["distribution"]}))}><option value="group">Por grupo / familia</option><option value="person">Por persona</option><option value="selected">Solo invitados específicos</option></Select></Field>{draft.distribution==="selected"?<div className="min-w-0 space-y-2 rounded-xl border border-[var(--line)] p-3"><p className="text-sm font-semibold">Destinatarios · {draft.recipient_ids.length} seleccionados</p><Input className="w-full min-w-0" placeholder="Buscar invitado..." value={recipientQuery} onChange={e=>setRecipientQuery(e.target.value)}/><div className="max-h-56 space-y-1 overflow-y-auto">{party.filter(g=>normalize(fullName(g)).includes(normalize(recipientQuery))).map(g=><label key={g.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-[var(--cream)]"><input type="checkbox" checked={draft.recipient_ids.includes(g.id)} onChange={e=>setDraft(d=>({...d,recipient_ids:e.target.checked?[...new Set([...d.recipient_ids,g.id])]:d.recipient_ids.filter(id=>id!==g.id)}))}/><span className="min-w-0 break-words">{fullName(g)}{invitationMap.get(g.id)?.rsvp==="declined"?" · No asiste":""}</span></label>)}</div>{draft.recipient_ids.filter(id=>!invitationMap.has(id)).map(id=><div key={id} className="flex items-center justify-between gap-2 text-xs text-[var(--burgundy)]"><span>{guestById.has(id)?fullName(guestById.get(id)!):"Invitado eliminado"} · Revisar</span><Button type="button" size="sm" variant="ghost" onClick={()=>setDraft(d=>({...d,recipient_ids:d.recipient_ids.filter(x=>x!==id)}))}>Quitar</Button></div>)}<p className="text-xs text-[var(--muted)]">Las cantidades se calculan únicamente para los destinatarios seleccionados que estén contabilizados según el filtro de asistencia.</p></div>:null}<div className="grid grid-cols-2 gap-2"><Field label="Unidades por entrega"><Input required type="number" min={1} max={10000} value={draft.units} onChange={e=>setDraft(d=>({...d,units:Number(e.target.value)}))}/></Field><Field label="Unidades extra"><Input required type="number" min={0} max={100000} value={draft.extra} onChange={e=>setDraft(d=>({...d,extra:Number(e.target.value)}))}/></Field></div><Field label="Unidades ya encargadas"><Input required type="number" min={0} max={100000} value={draft.ordered} onChange={e=>setDraft(d=>({...d,ordered:Number(e.target.value)}))}/></Field><Field label={`Precio unitario (${wedding.currency || "ARS"})`}><Input type="number" min={0} max={999999999999.99} step="0.01" inputMode="decimal" placeholder="Sin precio" value={draft.unit_price ?? ""} onChange={e=>setDraft(d=>({...d,unit_price:e.target.value===""?null:Number(e.target.value)}))}/></Field><div className="rounded-xl bg-[var(--moss-soft)] p-3"><p className="text-xs text-[var(--muted)]">{needed(draft)} unidades necesarias, incluidas las extra</p><p className="mt-1 font-semibold">Total estimado: {draft.unit_price===null?"—":money(estimated(draft) ?? 0)}</p></div><Field label="Notas"><Textarea value={draft.notes} onChange={e=>setDraft(d=>({...d,notes:e.target.value}))}/></Field><Button type="submit" disabled={busy||!draft.name.trim()||(draft.distribution==="selected"&&!draft.recipient_ids.length)} className="w-full">Guardar detalle</Button></form></Modal>
  </div>;
}
