"use client";

import Link from "next/link";
import { Crown, CheckCircle2, Users, Gamepad2, Plus, Pencil, Trash2, Loader2, AlertTriangle, TableProperties } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/planner/page-header";
import { useWedding } from "@/components/planner/wedding-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { createClient } from "@/lib/supabase/client";
import type { Guest, GuestInvitation, SeatingTable, TableAssignment } from "@/lib/types";

type Captain = { table_id: string; guest_id: string; status: "pending" | "notified" | "confirmed"; notes: string };
type Item = { id: string; name: string; kind: string; distribution: "table" | "captain" | "fixed"; units: number; extra: number; prepared: number; unit_price: number | null; notes: string };
const emptyItem: Omit<Item,"id"> = { name:"", kind:"Juego", distribution:"table", units:1, extra:0, prepared:0, unit_price:null, notes:"" };
const emptyCaptain: Omit<Captain,"table_id"> = { guest_id:"", status:"pending", notes:"" };
const statusLabels = { pending:"Por avisar", notified:"Avisado", confirmed:"Confirmado" };
const fullName = (g: Guest) => [g.first_name,g.last_name].join(" ");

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

export default function CaptainsPage() {
  const { wedding } = useWedding();
  const [tables,setTables] = useState<SeatingTable[]>([]);
  const [guests,setGuests] = useState<Guest[]>([]);
  const [assignments,setAssignments] = useState<TableAssignment[]>([]);
  const [invitations,setInvitations] = useState<GuestInvitation[]>([]);
  const [captains,setCaptains] = useState<Captain[]>([]);
  const [items,setItems] = useState<Item[]>([]);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [formError,setFormError] = useState("");
  const [filter,setFilter] = useState("all");
  const [captainTable,setCaptainTable] = useState<string|null>(null);
  const [captainDraft,setCaptainDraft] = useState(emptyCaptain);
  const [itemOpen,setItemOpen] = useState(false);
  const [itemId,setItemId] = useState<string|null>(null);
  const [draft,setDraft] = useState(emptyItem);
  const load = useCallback(async()=>{
    setLoading(true);setError("");
    try{
      const db=createClient();
      const [t,g,a,i,c,d]=await Promise.all([
        db.from("seating_tables").select("*").eq("wedding_id",wedding.id).order("sort_order").order("name"),
        db.from("guests").select("*").eq("wedding_id",wedding.id).order("last_name").order("first_name"),
        db.from("table_assignments").select("*").eq("wedding_id",wedding.id),
        db.from("guest_invitations").select("*").eq("wedding_id",wedding.id).eq("event_type","party"),
        db.from("table_captains").select("*").eq("wedding_id",wedding.id),
        db.from("captain_items").select("*").eq("wedding_id",wedding.id).order("name"),
      ]);
      if([t,g,a,i,c,d].some(r=>r.error))throw new Error("load");
      setTables((t.data||[]) as SeatingTable[]);setGuests((g.data||[]) as Guest[]);setAssignments((a.data||[]) as TableAssignment[]);
      setInvitations((i.data||[]) as GuestInvitation[]);setCaptains((c.data||[]) as Captain[]);setItems((d.data||[]) as Item[]);
    }catch{setError("No pudimos cargar los capitanes y juegos. Intentá nuevamente.");}
    finally{setLoading(false);}
  },[wedding.id]);
  useEffect(()=>{void Promise.resolve().then(load);},[load]);
  const guestMap=useMemo(()=>new Map(guests.map(g=>[g.id,g])),[guests]);
  const eligibleIds=useMemo(()=>new Set(invitations.filter(i=>i.invited&&i.rsvp!=="declined").map(i=>i.guest_id)),[invitations]);
  const captainMap=useMemo(()=>new Map(captains.map(c=>[c.table_id,c])),[captains]);
  const candidates=(id:string)=>guests.filter(g=>eligibleIds.has(g.id)&&assignments.some(a=>a.table_id===id&&a.guest_id===g.id));
  const valid=(c:Captain)=>eligibleIds.has(c.guest_id)&&assignments.some(a=>a.table_id===c.table_id&&a.guest_id===c.guest_id)&&guestMap.has(c.guest_id);
  const validCaptains=captains.filter(valid);
  const validCount=validCaptains.length;
  const confirmed=validCaptains.filter(c=>c.status==="confirmed").length;
  const busy=saving||loading||!!error;
  const needed=(item:Pick<Item,"distribution"|"units"|"extra">)=>(item.distribution==="table"?tables.length:item.distribution==="captain"?validCount:1)*item.units+item.extra;
  const estimate=(item:Pick<Item,"distribution"|"units"|"extra"|"unit_price">)=>item.unit_price===null?null:Math.round(needed(item)*item.unit_price*100)/100;
  const money=(n:number)=>new Intl.NumberFormat("es-AR",{style:"currency",currency:wedding.currency||"ARS",maximumFractionDigits:2}).format(n);
  const unpriced=items.filter(i=>i.unit_price===null).length;
  const total=items.reduce((s,i)=>s+(estimate(i)??0),0);
  const visible=tables.filter(t=>{const c=captainMap.get(t.id);return filter==="all"||filter==="missing"&&(!c||!valid(c))||filter==="assigned"&&!!c&&valid(c);});
  function openCaptain(id:string){
    const c=captainMap.get(id);setCaptainTable(id);setFormError("");
    setCaptainDraft(c?{guest_id:c.guest_id,status:c.status,notes:c.notes}:{...emptyCaptain});
  }
  async function saveCaptain(e:React.FormEvent){
    e.preventDefault();if(busy||!captainTable||!captainDraft.guest_id)return;
    if(!candidates(captainTable).some(g=>g.id===captainDraft.guest_id)){setFormError("Elegí una persona invitada a la Fiesta y asignada a esta mesa.");return;}
    setSaving(true);setFormError("");setNotice("");
    try{
      const r=await createClient().from("table_captains").upsert({wedding_id:wedding.id,table_id:captainTable,...captainDraft},{onConflict:"table_id"}).select("table_id").single();
      if(r.error||!r.data)throw new Error("save");
      setCaptainTable(null);setNotice("Capitán guardado.");await load();
    }catch{setFormError("No pudimos guardar el capitán. Revisá la asignación y reintentá.");}
    finally{setSaving(false);}
  }
  async function removeCaptain(id:string){
    if(busy||!confirm("¿Quitar el capitán de esta mesa? No se modificará la ubicación del invitado."))return;
    setSaving(true);setNotice("");
    try{
      const r=await createClient().from("table_captains").delete().eq("wedding_id",wedding.id).eq("table_id",id).select("table_id").single();
      if(r.error)throw r.error;setCaptainTable(null);setNotice("Capitán quitado.");await load();
    }catch{setNotice("No pudimos quitar el capitán.");}
    finally{setSaving(false);}
  }
  function openItem(item?:Item){
    setItemId(item?.id||null);setDraft(item?{name:item.name,kind:item.kind,distribution:item.distribution,units:item.units,extra:item.extra,prepared:item.prepared,unit_price:item.unit_price,notes:item.notes}:{...emptyItem});
    setFormError("");setItemOpen(true);
  }
  async function saveItem(e:React.FormEvent){
    e.preventDefault();if(busy||!draft.name.trim())return;
    if(![draft.units,draft.extra,draft.prepared].every(Number.isInteger)||draft.units<1||draft.units>100000||draft.extra<0||draft.extra>100000||draft.prepared<0||draft.prepared>100000){setFormError("Revisá las cantidades.");return;}
    if(draft.unit_price!==null&&(!Number.isFinite(draft.unit_price)||draft.unit_price<0||draft.unit_price>999999999999.99||Math.abs(draft.unit_price*100-Math.round(draft.unit_price*100))>0.001)){setFormError("Ingresá un precio válido de hasta dos decimales.");return;}
    setSaving(true);setFormError("");setNotice("");
    try{
      const db=createClient();const payload={...draft,name:draft.name.trim(),wedding_id:wedding.id};
      const r=itemId?await db.from("captain_items").update(payload).eq("wedding_id",wedding.id).eq("id",itemId).select("id").single():await db.from("captain_items").insert(payload).select("id").single();
      if(r.error||!r.data)throw new Error("save");
      setItemOpen(false);setNotice("Detalle guardado.");await load();
    }catch{setFormError("No pudimos guardar el detalle.");}
    finally{setSaving(false);}
  }
  async function removeItem(item:Item){
    if(busy||!confirm(`¿Eliminar "${item.name}"?`))return;
    setSaving(true);setNotice("");
    try{const r=await createClient().from("captain_items").delete().eq("wedding_id",wedding.id).eq("id",item.id).select("id").single();if(r.error)throw r.error;setNotice("Detalle eliminado.");await load();}
    catch{setNotice("No pudimos eliminar el detalle.");}finally{setSaving(false);}
  }

  return <div className="min-w-0 space-y-5">
    <PageHeader eyebrow="Que comience la diversión" title="Capitanes de mesa" description="Elegí a quienes van a animar cada mesa y organizá los juegos, materiales y detalles de la Fiesta." actions={<Link href="/mesas" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-medium hover:bg-[var(--cream-2)]"><TableProperties size={17}/> Ir a Mesas</Link>}/>
    <Card className="bg-[var(--ink)] p-5 text-white sm:p-6"><div className="flex items-center gap-3"><Crown size={30} className="text-[#c7d1b7]"/><div><p className="text-xs text-[#c7d1b7]">Los protagonistas de la diversión</p><h2 className="font-serif text-3xl">Una misión para cada mesa</h2></div></div><p className="mt-3 text-sm text-white/75">Cada mesa puede tener un capitán elegido entre las personas que tienen lugar allí y están invitadas a la Fiesta.</p></Card>
    {notice?<p role="status" className="rounded-xl bg-[var(--moss-soft)] p-3 text-sm">{notice}</p>:null}
    {error?<Card className="p-4"><p role="alert">{error}</p><Button className="mt-2" onClick={()=>void load()}>Reintentar</Button></Card>:null}
    {loading?<p role="status" className="flex items-center gap-2 text-sm"><Loader2 size={16} className="animate-spin"/> Actualizando…</p>:null}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[{label:"Mesas",value:tables.length,icon:TableProperties},{label:"Capitanes elegidos",value:validCount,icon:Crown},{label:"Por elegir o revisar",value:tables.length-validCount,icon:Users},{label:"Confirmados",value:confirmed,icon:CheckCircle2}].map(s=><Card key={s.label} className="p-4"><s.icon size={18} className="text-[var(--moss)]"/><p className="mt-2 text-xs text-[var(--muted)]">{s.label}</p><p className="text-2xl font-semibold">{loading||error?"—":s.value}</p></Card>)}</div>
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-serif text-2xl">Capitanes elegidos</h2><Select aria-label="Filtrar mesas" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todas las mesas</option><option value="missing">Sin capitán o por revisar</option><option value="assigned">Con capitán</option></Select></div>
      {!loading&&!error&&!tables.length?<Card className="p-4 text-sm">Todavía no hay mesas. <Link href="/mesas" className="underline text-[var(--moss)]">Creá las mesas primero.</Link></Card>:null}
      {!loading&&!error&&tables.length>0&&!visible.length?<Card className="p-4 text-sm">No hay mesas con este filtro.</Card>:null}
      <div className="grid min-w-0 w-full grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{visible.map(t=>{
        const c=captainMap.get(t.id);const good=!!c&&valid(c);const g=c?guestMap.get(c.guest_id):undefined;const people=candidates(t.id);
        return <div key={t.id} id={"mesa-"+t.id} className="min-w-0 scroll-mt-24"><Card className="h-full min-w-0 max-w-full overflow-hidden space-y-3 p-4"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="break-words font-serif text-xl">{t.name}</h3><p className="text-xs text-[var(--muted)]">{people.length} invitados disponibles</p></div><Crown size={22} className={good?"text-[var(--moss)]":"text-[var(--muted)]"}/></div>
          {c?<div className={good?"rounded-xl bg-[var(--moss-soft)] p-3":"rounded-xl bg-[var(--burgundy-soft)] p-3"}><p className="font-semibold">{g?fullName(g):"Invitado no disponible"}</p><p className="mt-1 text-xs">{good?statusLabels[c.status]:"Revisar: ya no está asignado a esta mesa o no asiste"}</p>{!good?<AlertTriangle size={16} className="mt-1 text-[var(--burgundy)]"/>:null}{c.notes?<div className="mt-2 min-w-0"><NotePreview note={c.notes}/></div>:null}</div>:<p className="rounded-xl bg-[var(--cream)] p-3 text-sm text-[var(--muted)]">Sin capitán elegido</p>}
          <div className="flex flex-wrap gap-2"><Button size="sm" variant={good?"secondary":"primary"} disabled={busy||!people.length} onClick={()=>openCaptain(t.id)}><Pencil size={15}/>{c?"Editar / cambiar":"Elegir capitán"}</Button>{c?<Button size="sm" variant="ghost" disabled={busy} onClick={()=>void removeCaptain(t.id)}><Trash2 size={15}/> Quitar</Button>:null}</div>
          {!people.length?<Link href="/mesas" className="text-xs text-[var(--moss)] underline">Asignar invitados a la mesa</Link>:null}</Card></div>;
      })}</div>
    </section>
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-serif text-2xl"><Gamepad2 size={22}/> Juegos y detalles</h2><Button disabled={busy} onClick={()=>openItem()}><Plus size={16}/> Agregar detalle</Button></div>
      <Card className="flex flex-wrap items-center justify-between gap-3 border-[var(--moss)] bg-[var(--moss-soft)] p-4"><div><h3 className="font-semibold">Presupuesto estimado</h3><p className="mt-1 text-xs text-[var(--muted)]">{unpriced?`${unpriced} de ${items.length} detalles sin precio · total parcial`:"Incluye las unidades extra"}</p></div><p className="text-2xl font-semibold">{loading||error||!items.length||unpriced===items.length?"—":money(total)}</p></Card>
      {!items.length&&!loading&&!error?<Card className="p-4 text-sm text-[var(--muted)]">Agregá juegos, instrucciones, premios, accesorios o regalos. Elegí si necesitás una cantidad por mesa, por capitán o una cantidad fija.</Card>:null}
      <div className="grid min-w-0 w-full grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{items.map(item=><Card key={item.id} className="min-w-0 max-w-full overflow-hidden space-y-3 p-4"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="text-xs text-[var(--muted)]">{item.kind}</p><h3 className="break-words font-serif text-xl">{item.name}</h3></div><div className="flex"><Button size="sm" variant="ghost" aria-label={"Editar "+item.name} disabled={busy} onClick={()=>openItem(item)}><Pencil size={15}/></Button><Button size="sm" variant="ghost" aria-label={"Eliminar "+item.name} disabled={busy} onClick={()=>void removeItem(item)}><Trash2 size={15}/></Button></div></div>
        <p className="text-sm">{item.units} {item.distribution==="fixed"?"unidades fijas":item.distribution==="table"?"por mesa":"por capitán elegido"} · {item.extra} extra</p>
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--cream)] p-3 text-center">{[{label:"Necesarios",value:needed(item)},{label:"Preparados",value:item.prepared},{label:"Faltantes",value:Math.max(0,needed(item)-item.prepared)}].map(x=><div key={x.label}><p className="text-xs text-[var(--muted)]">{x.label}</p><p className="text-xl font-semibold">{loading||error?"—":x.value}</p></div>)}</div>
        <div className="space-y-2 rounded-xl border border-[var(--line)] p-3"><div className="flex flex-wrap justify-between gap-2 text-sm"><span>Precio unitario</span><span>{item.unit_price===null?"Sin cargar":money(item.unit_price)}</span></div><div className="flex flex-wrap justify-between gap-2 border-t border-[var(--line)] pt-2"><span className="text-sm font-medium">Total estimado</span><span className="font-semibold text-[var(--moss-dark)]">{loading||error||item.unit_price===null?"—":money(estimate(item)??0)}</span></div></div><NotePreview note={item.notes}/></Card>)}</div>
    </section>
    <Modal open={!!captainTable} onClose={()=>{if(!saving)setCaptainTable(null);}} title="Elegir capitán de mesa" description={tables.find(t=>t.id===captainTable)?.name} size="sm"><form className="space-y-4" onSubmit={saveCaptain}>{formError?<p role="alert" className="text-sm text-red-600">{formError}</p>:null}
      <Field label="Capitán"><Select required value={captainDraft.guest_id} onChange={e=>setCaptainDraft(d=>({...d,guest_id:e.target.value,status:e.target.value===d.guest_id?d.status:"pending",notes:e.target.value===d.guest_id?d.notes:""}))}><option value="">Elegir invitado</option>{captainTable&&captainDraft.guest_id&&!candidates(captainTable).some(g=>g.id===captainDraft.guest_id)?<option value={captainDraft.guest_id} disabled>Capitán actual (revisar)</option>:null}{captainTable?candidates(captainTable).map(g=><option key={g.id} value={g.id}>{fullName(g)}</option>):null}</Select></Field>
      <Field label="Estado"><Select value={captainDraft.status} onChange={e=>setCaptainDraft(d=>({...d,status:e.target.value as Captain["status"]}))}>{Object.entries(statusLabels).map(([v,l])=><option value={v} key={v}>{l}</option>)}</Select></Field><Field label="Notas / misión"><Textarea rows={1} className="min-h-10 w-full min-w-0 resize-y" value={captainDraft.notes} onChange={e=>setCaptainDraft(d=>({...d,notes:e.target.value}))}/></Field><Button type="submit" className="w-full" disabled={busy||!captainDraft.guest_id}>Guardar capitán</Button></form></Modal>
    <Modal open={itemOpen} onClose={()=>{if(!saving)setItemOpen(false);}} title={itemId?"Editar detalle":"Nuevo juego o detalle"} size="lg"><form className="space-y-4" onSubmit={saveItem}>{formError?<p role="alert" className="text-sm text-red-600">{formError}</p>:null}
      <Field label="Nombre"><Input required maxLength={120} value={draft.name} onChange={e=>setDraft(d=>({...d,name:e.target.value}))}/></Field><div className="grid gap-3 sm:grid-cols-2"><Field label="Tipo"><Select value={draft.kind} onChange={e=>setDraft(d=>({...d,kind:e.target.value}))}>{["Juego","Material","Detalle","Regalo","Premio","Otro"].map(k=><option key={k}>{k}</option>)}</Select></Field><Field label="Cálculo de cantidad"><Select value={draft.distribution} onChange={e=>setDraft(d=>({...d,distribution:e.target.value as Item["distribution"]}))}><option value="table">Por mesa creada</option><option value="captain">Por capitán elegido</option><option value="fixed">Cantidad fija</option></Select></Field></div>
      <div className="grid gap-3 sm:grid-cols-2"><Field label={draft.distribution==="fixed"?"Cantidad fija":"Unidades por entrega"}><Input required type="number" min={1} max={100000} value={draft.units} onChange={e=>setDraft(d=>({...d,units:Number(e.target.value)}))}/></Field><Field label="Unidades extra"><Input required type="number" min={0} max={100000} value={draft.extra} onChange={e=>setDraft(d=>({...d,extra:Number(e.target.value)}))}/></Field><Field label="Unidades preparadas"><Input required type="number" min={0} max={100000} value={draft.prepared} onChange={e=>setDraft(d=>({...d,prepared:Number(e.target.value)}))}/></Field><Field label={`Precio unitario (${wedding.currency||"ARS"})`}><Input type="number" min={0} max={999999999999.99} step="0.01" placeholder="Sin precio" value={draft.unit_price??""} onChange={e=>setDraft(d=>({...d,unit_price:e.target.value===""?null:Number(e.target.value)}))}/></Field></div>
      <div className="rounded-xl bg-[var(--moss-soft)] p-3"><p className="text-sm">{needed(draft)} unidades necesarias</p><p className="font-semibold">Total estimado: {draft.unit_price===null?"—":money(estimate(draft)??0)}</p></div><Field label="Notas / instrucciones del juego"><Textarea rows={1} className="min-h-10 w-full min-w-0 resize-y" value={draft.notes} onChange={e=>setDraft(d=>({...d,notes:e.target.value}))}/></Field><Button type="submit" className="w-full" disabled={busy||!draft.name.trim()}>Guardar detalle</Button></form></Modal>
  </div>;
}
