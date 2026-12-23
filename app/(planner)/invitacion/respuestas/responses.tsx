"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowLeft, RefreshCw, MailOpen, Users, Heart, MessageCircle, Music, AlertCircle, Search } from "lucide-react";
import { PageHeader } from "@/components/planner/page-header";

type Answer = { submission_id: number; submitted_at: string; first_name: string; last_name: string; attending: boolean; church: boolean; party: boolean; dietary_notes: string | null; special_needs: string | null; message: string | null; song: string | null; comparison: string };
const example: Answer[] = [
  {submission_id:-1,submitted_at:"2026-12-23T17:00:00Z",first_name:"Valentina",last_name:"Ejemplo",attending:true,church:true,party:true,dietary_notes:"Menú vegetariano",special_needs:null,message:"¡Qué alegría compartir este día con ustedes! Les deseamos una vida llena de magia y amor.",song:"Perfect – Ed Sheeran",comparison:"Dato de prueba"},
  {submission_id:-1,submitted_at:"2026-12-23T17:00:00Z",first_name:"Mateo",last_name:"Ejemplo",attending:true,church:false,party:true,dietary_notes:null,special_needs:null,message:null,song:null,comparison:"Dato de prueba"},
  {submission_id:-1,submitted_at:"2026-12-23T17:00:00Z",first_name:"Clara",last_name:"Ejemplo",attending:false,church:false,party:false,dietary_notes:null,special_needs:null,message:"¡Les mando un abrazo enorme!",song:null,comparison:"Dato de prueba"}
];
const normalize = (s:string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const control = "min-h-11 rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm";
export default function Responses({rows,failed}:{rows:Answer[];failed:boolean}) {
  const router=useRouter();
  const [pending,startTransition]=useTransition();
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState("all");
  const [demo,setDemo]=useState(true);
  const groups = new Map<number,Answer[]>();
  for(const p of [...rows,...(demo?example:[])]) {
    const group=groups.get(p.submission_id)||[];
    group.push(p);groups.set(p.submission_id,group);
  }
  const matches=(p:Answer)=>normalize(p.first_name+" "+p.last_name+" "+(p.message||"")).includes(normalize(query.trim())) &&
    (filter==="all" || (filter==="church"&&p.attending&&p.church) || (filter==="party"&&p.attending&&p.party) || (filter==="declined"&&!p.attending) || (filter==="message"&&!!p.message?.trim()) || (filter==="review"&&p.comparison!=="Coincidencia"&&p.submission_id!==-1));
  const stats=[["Formularios",new Set(rows.map(r=>r.submission_id)).size],["Personas",rows.length],["Iglesia",rows.filter(r=>r.attending&&r.church).length],["Fiesta",rows.filter(r=>r.attending&&r.party).length],["No asisten",rows.filter(r=>!r.attending).length],["Mensajes",rows.filter(r=>r.message?.trim()).length]] as const;
  const visible=[...groups.entries()].filter(([,people])=>people.some(matches));
  return <div className="min-w-0 space-y-6">
    <Link href="/invitacion" className="inline-flex items-center gap-2 text-sm text-[var(--muted)]"><ArrowLeft size={16}/> Volver a invitación</Link>
    <PageHeader eyebrow="Palabras que guardaremos siempre" title="Respuestas de la invitación" description="Revisá cada formulario, sus integrantes, confirmaciones y mensajes. No modifica automáticamente el listado de invitados."/>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--ink)] p-5 text-white">
      <div><p className="flex items-center gap-2 text-xs text-white/70"><MailOpen size={15}/> Nuestra bandeja de respuestas</p><h2 className="mt-2 font-serif text-2xl">Cada respuesta cuenta una historia</h2></div>
      <button onClick={()=>startTransition(()=>router.refresh())} disabled={pending} className="flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-[var(--ink)]"><RefreshCw size={16} className={pending?"animate-spin":""}/> Actualizar</button>
    </div>
    {failed&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">No se pudieron consultar las respuestas reales. Intentá actualizar. Los totales no están disponibles.</p>}
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">{stats.map(([label,n])=><div key={label} className="rounded-2xl border border-[var(--line)] bg-white p-4"><p className="text-xs text-[var(--muted)]">{label}</p><p className="mt-2 font-serif text-3xl">{failed?"—":n}</p></div>)}</div>
    <p className="text-xs text-[var(--muted)]">Totales de respuestas recibidas, no de invitados únicos. Las respuestas repetidas requieren revisión. Los ejemplos no cuentan.</p>
    <div className="flex flex-wrap items-center gap-3">
      <label className="relative min-w-[180px] flex-1"><Search size={17} className="absolute left-3 top-3 text-[var(--muted)]"/><input aria-label="Buscar respuestas" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar por nombre o mensaje..." className={control+" w-full pl-10"}/></label>
      <select aria-label="Filtrar respuestas" value={filter} onChange={e=>setFilter(e.target.value)} className={control}><option value="all">Todas las respuestas</option><option value="church">Iglesia</option><option value="party">Fiesta</option><option value="declined">No asisten</option><option value="message">Con mensaje</option><option value="review">Requieren revisión</option></select>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={demo} onChange={e=>setDemo(e.target.checked)}/> Mostrar ejemplo</label>
    </div>
    {visible.length===0&&<div className="rounded-2xl border border-[var(--line)] bg-white p-10 text-center"><MailOpen className="mx-auto mb-3 text-[var(--moss)]"/><p className="font-serif text-xl">No hay respuestas para mostrar</p><p className="mt-2 text-sm text-[var(--muted)]">Cuando reciban confirmaciones aparecerán acá.</p></div>}
    <div className="grid gap-4 xl:grid-cols-2">{visible.map(([id,people])=><article key={id} className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--cream)] p-5"><div className="flex items-center gap-3"><span className="rounded-full bg-[var(--moss-soft)] p-3 text-[var(--moss-dark)]"><Users size={20}/></span><div><h3 className="font-serif text-xl">{people.length===1?"Respuesta individual":"Respuesta grupal"}</h3><p className="text-xs text-[var(--muted)]">{people.length} {people.length===1?"persona":"personas"} · {new Intl.DateTimeFormat("es-AR",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Argentina/Buenos_Aires"}).format(new Date(people[0].submitted_at))}</p></div></div>{id===-1?<span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">Dato de prueba</span>:<span className="text-xs text-[var(--muted)]">Envío #{id}</span>}</header>
      <div className="divide-y divide-[var(--line)] px-5">{people.map((p,i)=><div key={i} className="space-y-2 py-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{p.first_name} {p.last_name}</p><div className="flex gap-1.5 text-xs">{!p.attending?<span className="rounded-full bg-red-50 px-2 py-1 text-red-800">No asiste</span>:<>{p.church&&<span className="rounded-full bg-[var(--moss-soft)] px-2 py-1">Iglesia ✓</span>}{p.party&&<span className="rounded-full bg-[var(--moss-soft)] px-2 py-1">Fiesta ✓</span>}</>}</div></div>
      {id!==-1&&<p className={"flex items-center gap-1 text-xs "+(p.comparison==="Coincidencia"?"text-[var(--moss)]":"text-amber-800")}>{p.comparison!=="Coincidencia"&&<AlertCircle size={13}/>} {p.comparison}</p>}
      {p.dietary_notes&&<p className="break-words text-xs"><strong>Menú:</strong> {p.dietary_notes}</p>}{p.special_needs&&<p className="break-words text-xs"><strong>Necesidades:</strong> {p.special_needs}</p>}{p.song&&<p className="flex items-start gap-2 break-words text-xs"><Music size={14} className="shrink-0"/> {p.song}</p>}
      {p.message?.trim()&&<div className="rounded-xl bg-[var(--cream)] p-3"><p className="flex items-center gap-2 text-xs font-semibold text-[var(--moss-dark)]"><MessageCircle size={14}/> Mensaje para los novios <Heart size={12}/></p><p className="mt-2 whitespace-pre-wrap break-words font-serif text-base leading-relaxed">{p.message}</p></div>}
      </div>)}</div>
    </article>)}</div>
  </div>;
}
