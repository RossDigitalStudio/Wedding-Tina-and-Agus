"use client";

import { Heart, Users, Gift, Plus, Pencil, Trash2, Loader2, CheckCircle2, ClipboardList, Sparkles, Star } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/planner/page-header";
import { useWedding } from "@/components/planner/wedding-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { createClient } from "@/lib/supabase/client";
import type { Guest } from "@/lib/types";

type Role="bridesmaid"|"bestman";
type Scope=Role|"individual"|"all";
type Member={id:string;guest_id:string;role:Role;is_witness:boolean;status:"pending"|"asked"|"confirmed"|"declined";notes:string};
type Detail={id:string;member_id:string|null;scope:Scope;kind:string;name:string;quantity:number;unit_price:number|null;status:"pending"|"in_progress"|"done";due_date:string|null;notes:string};
const roles:Role[]=["bridesmaid","bestman"];
const roleNames={bridesmaid:"Bridesmaids",bestman:"Best Men"};
const memberStatus={pending:"Por preguntar",asked:"Propuesta hecha",confirmed:"Confirmado",declined:"No aceptó"};
const detailStatus={pending:"Pendiente",in_progress:"En preparación",done:"Listo"};
const kinds=["Regalo","Tarea","Vestimenta","Accesorio","Otro"];
const fullName=(g:Guest)=>[g.first_name,g.last_name].join(" ");
const normalize=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const blankMember:Omit<Member,"id">={guest_id:"",role:"bridesmaid",is_witness:false,status:"pending",notes:""};
const blankDetail={member_id:"",scope:"all" as Scope,kind:"Regalo",name:"",quantity:"1",unit_price:"",status:"pending" as Detail["status"],due_date:"",notes:""};
const gridClass="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3";
function Note({value}:{value:string}){
  const text=value.trim().replace(/\s+/g," ");if(!text)return null;
  let href:string|null=null;
  if(/^https?:\/\/\S+$/i.test(value.trim())){try{const u=new URL(value.trim());if(u.protocol==="http:"||u.protocol==="https:")href=u.href;}catch{}}
  const preview=Array.from(text).length>72?Array.from(text).slice(0,71).join("")+"…":text;
  return <div className="min-w-0 overflow-hidden" style={{contain:"inline-size"}}>{href?<a className="block truncate text-xs underline text-[var(--moss-dark)]" href={href} title={value} target="_blank" rel="noopener noreferrer">{preview}</a>:<p className="truncate text-xs text-[var(--muted)]" title={value}>{preview}</p>}</div>;
}

export default function BridalPartyPage(){
  const {wedding}=useWedding();
  const [guests,setGuests]=useState<Guest[]>([]);
  const [members,setMembers]=useState<Member[]>([]);
  const [details,setDetails]=useState<Detail[]>([]);
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [formError,setFormError]=useState("");
  const [editor,setEditor]=useState<"member"|"detail"|null>(null);
  const [editing,setEditing]=useState<string|null>(null);
  const [memberDraft,setMemberDraft]=useState(blankMember);
  const [draft,setDraft]=useState(blankDetail);
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState("all");
  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try{
      const db=createClient();
      const [g,m,d]=await Promise.all([
        db.from("guests").select("*").eq("wedding_id",wedding.id).order("last_name").order("first_name"),
        db.from("bridal_party_members").select("*").eq("wedding_id",wedding.id),
        db.from("bridal_party_details").select("*").eq("wedding_id",wedding.id).order("name")
      ]);
      if([g,m,d].some(r=>r.error))throw new Error("load");
      setGuests((g.data||[]) as Guest[]);setMembers((m.data||[]) as Member[]);setDetails((d.data||[]) as Detail[]);
    }catch{setError("No pudimos cargar el equipo de boda. Reintentá.");}
    finally{setLoading(false);}
  },[wedding.id]);
  useEffect(()=>{void Promise.resolve().then(load);},[load]);
  const busy=loading||saving||!!error;
  const guestMap=new Map(guests.map(g=>[g.id,g]));
  const memberMap=new Map(members.map(m=>[m.id,m]));
  const nameOf=(m:Member)=>guestMap.has(m.guest_id)?fullName(guestMap.get(m.guest_id)!):"Invitado no disponible";
  const active=members.filter(m=>m.status!=="declined");
  const witnesses=members.filter(m=>m.is_witness).sort((a,b)=>nameOf(a).localeCompare(nameOf(b),"es"));
  const witnessCount=witnesses.length;
  const targetMembers=(scope:Scope,id:string|null)=>active.filter(m=>scope==="all"||scope==="individual"&&m.id===id||scope===m.role);
  const applies=(d:Detail,m:Member)=>d.scope==="all"||d.scope===m.role||d.scope==="individual"&&d.member_id===m.id;
  const units=(d:Detail)=>d.kind==="Tarea"?0:d.quantity*targetMembers(d.scope,d.member_id).length;
  const cost=(d:Detail)=>d.kind==="Tarea"||d.unit_price===null?null:units(d)*d.unit_price;
  const money=(v:number)=>new Intl.NumberFormat("es-AR",{style:"currency",currency:wedding.currency||"ARS",maximumFractionDigits:2}).format(v);
  const total=details.reduce((sum,d)=>sum+(cost(d)??0),0);
  const unpriced=details.filter(d=>d.kind!=="Tarea"&&d.unit_price===null).length;
  const detailLabel=(d:Detail)=>d.scope==="individual"?(memberMap.has(d.member_id||"")?nameOf(memberMap.get(d.member_id!)!):"Sin destinatario"):d.scope==="all"?"Ambos grupos":roleNames[d.scope];
  function openMember(role:Role,m?:Member){
    setEditing(m?.id||null);setMemberDraft(m?{guest_id:m.guest_id,role:m.role,is_witness:m.is_witness,status:m.status,notes:m.notes}:{...blankMember,role});setQuery("");setFormError("");setEditor("member");
  }
  function openDetail(scope:Scope="all",memberId="",d?:Detail){
    setEditing(d?.id||null);setDraft(d?{member_id:d.member_id||"",scope:d.scope,kind:d.kind,name:d.name,quantity:String(d.quantity),unit_price:d.unit_price===null?"":String(d.unit_price),status:d.status,due_date:d.due_date||"",notes:d.notes}:{...blankDetail,scope,member_id:memberId});setFormError("");setEditor("detail");
  }
  async function save(e:React.FormEvent){
    e.preventDefault();if(busy||!editor)return;
    setSaving(true);setFormError("");setNotice("");
    try{
      const db=createClient();
      if(editor==="member"){
        if(!guestMap.has(memberDraft.guest_id)||members.some(m=>m.guest_id===memberDraft.guest_id&&m.id!==editing)){setFormError("Elegí un invitado que todavía no esté en el equipo.");return;}
        const payload={...memberDraft,notes:memberDraft.notes.trim(),wedding_id:wedding.id};
        const r=editing?await db.from("bridal_party_members").update(payload).eq("id",editing).eq("wedding_id",wedding.id).select("id").single():await db.from("bridal_party_members").insert(payload).select("id").single();
        if(r.error||!r.data)throw new Error("member");
      }else{
        const task=draft.kind==="Tarea";
        const quantity=task?1:Number(draft.quantity);
        const price=task||draft.unit_price.trim()===""?null:Number(draft.unit_price);
        if(!draft.name.trim()||!Number.isInteger(quantity)||quantity<1||quantity>10000||price!==null&&(!Number.isFinite(price)||price<0||price>999999999999.99||Math.abs(price*100-Math.round(price*100))>0.001)||draft.scope==="individual"&&!memberMap.has(draft.member_id)){setFormError("Revisá el nombre, el destinatario, la cantidad y el precio.");return;}
        const payload={wedding_id:wedding.id,scope:draft.scope,member_id:draft.scope==="individual"?draft.member_id:null,kind:draft.kind,name:draft.name.trim(),quantity,unit_price:price,status:draft.status,due_date:draft.due_date||null,notes:draft.notes.trim()};
        const r=editing?await db.from("bridal_party_details").update(payload).eq("id",editing).eq("wedding_id",wedding.id).select("id").single():await db.from("bridal_party_details").insert(payload).select("id").single();
        if(r.error||!r.data)throw new Error("detail");
      }
      setEditor(null);setNotice("Cambios guardados.");await load();
    }catch{setFormError("No pudimos guardar los cambios. Intentá nuevamente.");}
    finally{setSaving(false);}
  }
  async function remove(table:"bridal_party_members"|"bridal_party_details",id:string,label:string){
    if(busy||!confirm("¿Quitar "+label+"?"+(table==="bridal_party_members"?" Se eliminarán sus detalles individuales, pero no el invitado ni los detalles compartidos.":"")))return;
    setSaving(true);setNotice("");
    try{const r=await createClient().from(table).delete().eq("id",id).eq("wedding_id",wedding.id).select("id").single();if(r.error)throw r.error;setNotice("Eliminado.");await load();}
    catch{setNotice("No pudimos eliminarlo. Reintentá.");}finally{setSaving(false);}
  }
  async function toggleWitness(m:Member){
    if(busy)return;
    setSaving(true);setNotice("");
    try{
      const is_witness=!m.is_witness;
      const r=await createClient().from("bridal_party_members").update({is_witness}).eq("wedding_id",wedding.id).eq("id",m.id).select("id,is_witness").single();
      if(r.error||!r.data)throw new Error("witness");
      setMembers(old=>old.map(x=>x.id===m.id?{...x,is_witness:r.data.is_witness}:x));
      setNotice(is_witness?nameOf(m)+" marcado como testigo.":nameOf(m)+" ya no está marcado como testigo.");
    }catch{setNotice("No pudimos actualizar el testigo. Reintentá.");}
    finally{setSaving(false);}
  }
  async function toggleDone(d:Detail){
    if(busy)return;setSaving(true);setNotice("");
    try{const status=d.status==="done"?"pending":"done";const r=await createClient().from("bridal_party_details").update({status}).eq("id",d.id).eq("wedding_id",wedding.id).select("id").single();if(r.error)throw r.error;setDetails(old=>old.map(x=>x.id===d.id?{...x,status}:x));}
    catch{setNotice("No pudimos actualizar el estado.");}finally{setSaving(false);}
  }
  const draftCount=targetMembers(draft.scope,draft.member_id).length;
  const visibleDetails=details.filter(d=>filter==="all"||filter==="pending"&&d.status!=="done"||filter==="done"&&d.status==="done"||filter==="Regalo"&&d.kind==="Regalo"||filter==="Tarea"&&d.kind==="Tarea");
  return <div className="min-w-0 space-y-6">
    <PageHeader eyebrow="Nuestro equipo de boda" title="Bridesmaids & Best Men" description="Elegí a quienes los acompañarán y organizá sus regalos, tareas, vestimenta y detalles especiales." actions={<Button disabled={busy} onClick={()=>openDetail()}><Plus size={16}/> Nuevo detalle</Button>}/>
    <Card className="bg-[var(--ink)] p-5 text-white sm:p-6"><div className="flex items-center gap-3"><Heart size={28} className="text-[#c7d1b7]"/><div><p className="text-xs text-white/70">Las personas que nos acompañan</p><h2 className="font-serif text-3xl">Nuestro equipo, nuestros cómplices</h2></div></div><p className="mt-3 text-sm text-white/75">Todo lo que hay que preparar para ellos, en un solo lugar.</p></Card>
    {loading?<p role="status" className="flex items-center gap-2 text-sm"><Loader2 size={16} className="animate-spin"/> Actualizando…</p>:null}
    {error?<Card className="p-4"><p role="alert">{error}</p><Button onClick={()=>void load()}>Reintentar</Button></Card>:null}
    {notice?<p role="status" className="rounded-xl bg-[var(--moss-soft)] p-3 text-sm">{notice}</p>:null}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[{label:"Bridesmaids",value:active.filter(m=>m.role==="bridesmaid").length},{label:"Best Men",value:active.filter(m=>m.role==="bestman").length},{label:"Confirmados",value:members.filter(m=>m.status==="confirmed").length},{label:"Presupuesto del equipo",value:!details.some(d=>cost(d)!==null)?"—":money(total)}].map(x=><Card key={x.label} className="min-w-0 p-4"><p className="text-xs text-[var(--muted)]">{x.label}</p><p className="mt-2 break-words text-xl font-semibold">{loading||error?"—":x.value}</p>{x.label==="Presupuesto del equipo"&&unpriced>0?<p className="text-xs text-[var(--muted)]">{unpriced} sin precio · parcial</p>:null}</Card>)}</div>
    {!error?<Card className="min-w-0 overflow-hidden border-amber-200 bg-amber-50/60 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800"><Star size={20}/></div><div className="min-w-0"><h2 className="font-serif text-xl">Nuestros testigos</h2><p className="text-xs text-[var(--muted)]">Elegí a las personas que serán testigos desde sus fichas.</p></div></div>
        <div className="text-right"><p className="text-2xl font-semibold text-amber-900">{loading?"—":witnessCount}</p><p className="text-xs text-[var(--muted)]">Meta orientativa: 4</p></div>
      </div>
      <div role="progressbar" aria-label="Testigos elegidos respecto de la meta de cuatro" aria-valuemin={0} aria-valuemax={4} aria-valuenow={Math.min(witnessCount,4)} className="mt-3 h-1.5 overflow-hidden rounded-full bg-amber-100"><div className="h-full rounded-full bg-amber-500 transition-all" style={{width:Math.min(witnessCount/4*100,100)+"%"}}/></div>
      {!loading&&witnesses.length?<div className="mt-3 flex flex-wrap gap-2">{witnesses.map(m=><span key={m.id} title={roleNames[m.role]} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-amber-200 bg-white px-2.5 py-1 text-xs font-medium text-amber-900"><Star size={12} className="shrink-0 fill-current"/><span className="break-words">{nameOf(m)}{m.status==="declined"?" · Revisar":""}</span></span>)}</div>:null}
      {!loading&&witnesses.length===0?<p className="mt-3 text-xs text-[var(--muted)]">Todavía no eligieron testigos.</p>:null}
    </Card>:null}
    {!error&&roles.map(role=><section key={role} className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-serif text-2xl">{role==="bridesmaid"?<Sparkles size={21}/>:<Users size={21}/>} {roleNames[role]}</h2><div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" disabled={busy} onClick={()=>openDetail(role)}><Gift size={15}/> Detalle grupal</Button><Button size="sm" disabled={busy} onClick={()=>openMember(role)}><Plus size={15}/> Elegir integrante</Button></div></div>
      <div className={gridClass}>{members.filter(m=>m.role===role).sort((a,b)=>nameOf(a).localeCompare(nameOf(b),"es")).map(m=>{const related=details.filter(d=>applies(d,m));return <Card key={m.id} className={`min-w-0 overflow-hidden p-4 space-y-3 ${m.is_witness?"border-amber-400 bg-amber-50/40 ring-1 ring-amber-200":""}`}><div className="flex items-start gap-3"><div className={role==="bridesmaid"?"flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-rose-100 font-serif text-lg text-rose-900":"flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--moss-soft)] font-serif text-lg text-[var(--moss-dark)]"}>{nameOf(m).split(" ").filter(Boolean).slice(0,2).map(s=>s[0]).join("").toUpperCase()}</div><div className="min-w-0 flex-1"><h3 className="break-words font-serif text-xl">{nameOf(m)}</h3><p className="text-xs text-[var(--muted)]">{memberStatus[m.status]}</p>{m.is_witness?<span className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900"><Star size={12} className="fill-current"/> Testigo</span>:null}</div><div className="flex shrink-0 gap-0.5"><Button size="sm" variant="ghost" className="h-8 w-8 p-0" aria-label={"Editar "+nameOf(m)} disabled={busy} onClick={()=>openMember(role,m)}><Pencil size={14}/></Button><Button size="sm" variant="ghost" className="h-8 w-8 p-0" aria-label={"Quitar "+nameOf(m)} disabled={busy} onClick={()=>void remove("bridal_party_members",m.id,nameOf(m))}><Trash2 size={14}/></Button></div></div><Note value={m.notes}/><label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--line)] px-2.5 py-2 text-xs font-medium"><input type="checkbox" className="accent-amber-600" checked={m.is_witness} disabled={busy} onChange={()=>void toggleWitness(m)}/>{m.is_witness?"Elegido como testigo":"Marcar como testigo"}</label>
      <div className="rounded-xl bg-[var(--cream)] p-3"><p className="text-xs font-semibold">Regalos y tareas · {related.length}</p>{related.length? <div className="mt-2 space-y-1">{related.map(d=><button key={d.id} type="button" disabled={busy} onClick={()=>openDetail(d.scope,d.member_id||"",d)} className="flex w-full min-w-0 items-center gap-2 text-left text-xs hover:underline">{d.status==="done"?<CheckCircle2 size={13} className="shrink-0 text-[var(--moss)]"/>:d.kind==="Tarea"?<ClipboardList size={13} className="shrink-0"/>:<Gift size={13} className="shrink-0"/>}<span className="flex-1 truncate" title={d.name}>{d.name}</span><span className="shrink-0 text-[var(--muted)]">{d.scope==="individual"?"Individual":"Grupal"}</span></button>)}</div>:<p className="mt-1 text-xs text-[var(--muted)]">Todavía no hay detalles asignados.</p>}</div><Button size="sm" variant="secondary" className="w-full" disabled={busy} onClick={()=>openDetail("individual",m.id)}><Plus size={15}/> Agregar regalo o tarea</Button></Card>})}
      {!members.some(m=>m.role===role)&&!loading?<Card className="p-5 text-sm text-[var(--muted)]">Todavía no hay integrantes. Elegilos de la lista de invitados.</Card>:null}</div>
    </section>)}
    {!error?<section className="min-w-0 space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-serif text-2xl">Regalos, tareas y detalles</h2><p className="text-xs text-[var(--muted)]">Los detalles grupales se cuentan una sola vez y las cantidades se ajustan a los integrantes activos.</p></div><Button disabled={busy} onClick={()=>openDetail()}><Plus size={16}/> Agregar</Button></div>
      <Select aria-label="Filtrar detalles" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todos</option><option value="Regalo">Regalos</option><option value="Tarea">Tareas</option><option value="pending">Pendientes</option><option value="done">Listos</option></Select>
      <div className={gridClass}>{visibleDetails.map(d=><Card key={d.id} className="min-w-0 overflow-hidden space-y-3 p-4"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="text-xs text-[var(--muted)]">{d.kind} · {detailLabel(d)}</p><h3 className="break-words font-serif text-xl">{d.name}</h3></div><div className="flex shrink-0"><Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label={"Editar "+d.name} disabled={busy} onClick={()=>openDetail(d.scope,d.member_id||"",d)}><Pencil size={14}/></Button><Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label={"Eliminar "+d.name} disabled={busy} onClick={()=>void remove("bridal_party_details",d.id,d.name)}><Trash2 size={14}/></Button></div></div><p className="text-xs text-[var(--muted)]">{targetMembers(d.scope,d.member_id).length} destinatarios activos{d.due_date?" · "+d.due_date.split("-").reverse().join("/"):""}</p>{d.kind!=="Tarea"?<div className="rounded-xl bg-[var(--cream)] p-3 text-sm"><p>{d.quantity} por persona · <strong>{units(d)} unidades</strong></p><p className="mt-1 text-xs text-[var(--muted)]">Unitario: {d.unit_price===null?"Sin precio":money(d.unit_price)}</p><p className="mt-1 font-semibold">Total: {cost(d)===null?"—":money(cost(d)!)}</p></div>:null}<Note value={d.notes}/><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-medium">{detailStatus[d.status]}{d.scope!=="individual"?" · grupal":""}</span><Button size="sm" variant="secondary" disabled={busy} onClick={()=>void toggleDone(d)}><CheckCircle2 size={14}/>{d.status==="done"?"Reabrir":"Marcar listo"}</Button></div></Card>)}</div>
      {!visibleDetails.length&&!loading?<Card className="p-4 text-sm text-[var(--muted)]">No hay detalles con este filtro.</Card>:null}
    </section>:null}
    <Modal open={editor==="member"} onClose={()=>{if(!saving)setEditor(null);}} title={editing?"Editar integrante":"Elegir integrante"} size="sm"><form className="space-y-4" onSubmit={save}>{formError?<p role="alert" className="text-sm text-red-600">{formError}</p>:null}
      <Field label="Grupo"><Select value={memberDraft.role} onChange={e=>setMemberDraft(d=>({...d,role:e.target.value as Role}))}>{roles.map(r=><option key={r} value={r}>{roleNames[r]}</option>)}</Select></Field>
      <Field label="Buscar invitado"><Input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nombre o apellido"/></Field>
      <div className="max-h-56 overflow-y-auto rounded-xl border border-[var(--line)] p-2">{guests.filter(g=>(g.id===memberDraft.guest_id||!members.some(m=>m.guest_id===g.id))&&normalize(fullName(g)).includes(normalize(query))).map(g=><label key={g.id} className="flex cursor-pointer items-center gap-2 rounded-lg p-2 text-sm hover:bg-[var(--cream)]"><input type="radio" name="guest" checked={memberDraft.guest_id===g.id} disabled={!!editing&&memberDraft.guest_id!==g.id} onChange={()=>setMemberDraft(d=>({...d,guest_id:g.id}))}/>{fullName(g)}</label>)}</div>
      <Field label="Estado"><Select value={memberDraft.status} onChange={e=>setMemberDraft(d=>({...d,status:e.target.value as Member["status"]}))}>{Object.entries(memberStatus).map(([v,l])=><option key={v} value={v}>{l}</option>)}</Select></Field>
      <label className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900"><input type="checkbox" checked={memberDraft.is_witness} onChange={e=>setMemberDraft(d=>({...d,is_witness:e.target.checked}))} className="accent-amber-600"/> Será nuestro testigo</label><Field label="Notas"><Textarea rows={1} className="min-h-10 w-full min-w-0 resize-y" value={memberDraft.notes} onChange={e=>setMemberDraft(d=>({...d,notes:e.target.value}))}/></Field><Button type="submit" className="w-full" disabled={busy||!memberDraft.guest_id}>Guardar integrante</Button>
    </form></Modal>
    <Modal open={editor==="detail"} onClose={()=>{if(!saving)setEditor(null);}} title={editing?"Editar detalle":"Nuevo regalo o tarea"} size="sm"><form className="space-y-4" onSubmit={save}>{formError?<p role="alert" className="text-sm text-red-600">{formError}</p>:null}
      <Field label="Nombre"><Input required maxLength={120} value={draft.name} onChange={e=>setDraft(d=>({...d,name:e.target.value}))} placeholder="Ej. Caja de propuesta"/></Field>
      <Field label="Tipo"><Select value={draft.kind} onChange={e=>setDraft(d=>({...d,kind:e.target.value}))}>{kinds.map(k=><option key={k}>{k}</option>)}</Select></Field>
      <Field label="Destinatarios"><Select value={draft.scope} onChange={e=>setDraft(d=>({...d,scope:e.target.value as Scope,member_id:""}))}><option value="all">Ambos grupos</option>{roles.map(r=><option value={r} key={r}>{roleNames[r]}</option>)}<option value="individual">Una persona</option></Select></Field>
      {draft.scope==="individual"?<Field label="Integrante"><Select required value={draft.member_id} onChange={e=>setDraft(d=>({...d,member_id:e.target.value}))}><option value="">Elegir persona</option>{members.map(m=><option value={m.id} key={m.id}>{nameOf(m)} · {roleNames[m.role]}</option>)}</Select></Field>:null}
      {draft.kind!=="Tarea"?<><div className="grid grid-cols-2 gap-3"><Field label="Unidades por persona"><Input required type="number" min={1} max={10000} value={draft.quantity} onChange={e=>setDraft(d=>({...d,quantity:e.target.value}))}/></Field><Field label="Precio unitario"><Input type="number" min={0} step="0.01" max={999999999999.99} placeholder="Sin precio" value={draft.unit_price} onChange={e=>setDraft(d=>({...d,unit_price:e.target.value}))}/></Field></div><p className="rounded-xl bg-[var(--moss-soft)] p-3 text-sm">{draftCount} destinatarios · {(Number(draft.quantity)||0)*draftCount} unidades · Total: {draft.unit_price.trim()===""?"—":money((Number(draft.quantity)||0)*draftCount*(Number(draft.unit_price)||0))}</p></>:<p className="text-xs text-[var(--muted)]">El estado de una tarea grupal es compartido. Para seguimiento individual, creá una tarea por persona.</p>}
      <Field label="Fecha límite (opcional)"><Input type="date" value={draft.due_date} onChange={e=>setDraft(d=>({...d,due_date:e.target.value}))}/></Field>
      <Field label="Estado"><Select value={draft.status} onChange={e=>setDraft(d=>({...d,status:e.target.value as Detail["status"]}))}>{Object.entries(detailStatus).map(([v,l])=><option key={v} value={v}>{l}</option>)}</Select></Field>
      <Field label="Notas / enlace"><Textarea rows={1} className="min-h-10 w-full min-w-0 resize-y" value={draft.notes} onChange={e=>setDraft(d=>({...d,notes:e.target.value}))}/></Field>
      <Button type="submit" className="w-full" disabled={busy||!draft.name.trim()||draft.scope==="individual"&&!draft.member_id}>Guardar detalle</Button>
    </form></Modal>
  </div>;
}
