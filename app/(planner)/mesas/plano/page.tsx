"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Crown, GripVertical, Maximize, Minimize, Minus, Plus, RefreshCw, UserRound, X } from "lucide-react";
import { PageHeader } from "@/components/planner/page-header";
import { useWedding } from "@/components/planner/wedding-context";
import { createClient } from "@/lib/supabase/client";
import { DEFAULT_GROUP_ORDER, sortGuests } from "@/lib/guest-order";
import type { Guest, GuestGroup, GuestInvitation, SeatingTable, TableAssignment } from "@/lib/types";

const positions = [[1,278,110],[2,126,155],[3,265,278],[4,313,440],[5,125,510],[6,260,590],[7,90,690],[8,247,752],[9,930,170],[10,793,297],[11,1016,328],[12,878,465]] as const;
const W=1125,H=850,S=1.65;
const name=(g:Guest)=>[g.first_name,g.last_name].filter(Boolean).join(" ");
const norm=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
type Captain={table_id:string;guest_id:string};
type Data={tables:SeatingTable[]; assignments:TableAssignment[]; guests:Guest[]; groups:GuestGroup[]; invitations:GuestInvitation[]; captains:Captain[]};
const empty:Data={tables:[],assignments:[],guests:[],groups:[],invitations:[],captains:[]};
export default function FloorPlan(){
  const {wedding}=useWedding();
  const [data,setData]=useState<Data>(empty);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [selected,setSelected]=useState("");
  const [drag,setDrag]=useState("");
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState("all");
  const [confirmed,setConfirmed]=useState(false);
  const [zoom,setZoom]=useState(0.65);
  const [expanded,setExpanded]=useState(false);
  const viewport=useRef<HTMLDivElement>(null);
  const lock=useRef(false);
  const load=useCallback(async()=>{
    setLoading(true);
    try{
      const db=createClient();
      const results=await Promise.all([
        db.from("seating_tables").select("*").eq("wedding_id",wedding.id),
        db.from("table_assignments").select("*").eq("wedding_id",wedding.id),
        db.from("guests").select("*").eq("wedding_id",wedding.id),
        db.from("guest_groups").select("*").eq("wedding_id",wedding.id),
        db.from("guest_invitations").select("*").eq("wedding_id",wedding.id).eq("event_type","party"),
        db.from("table_captains").select("table_id,guest_id").eq("wedding_id",wedding.id)
      ]);
      if(results.some(r=>r.error))throw new Error("load");
      setData({tables:results[0].data as SeatingTable[],assignments:results[1].data as TableAssignment[],guests:results[2].data as Guest[],groups:results[3].data as GuestGroup[],invitations:results[4].data as GuestInvitation[],captains:results[5].data as Captain[]});
      setError("");
    }catch{setError("No pudimos cargar el plano. Volvé a actualizar.");}
    finally{setLoading(false);}
  },[wedding.id]);
  useEffect(()=>{void Promise.resolve().then(load);},[load]);
  const fit=useCallback(()=>{const el=viewport.current;if(el){setZoom(Math.max(.15,Math.min(1,(el.clientWidth-12)/(W*S),(el.clientHeight-12)/(H*S))));el.scrollTo(0,0);}},[]);
  useEffect(()=>{const frame=requestAnimationFrame(fit);return()=>cancelAnimationFrame(frame);},[fit,expanded]);
  useEffect(()=>{
    if(!expanded)return;
    const previous=document.body.style.overflow;
    document.body.style.overflow="hidden";
    const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setExpanded(false);};
    window.addEventListener("keydown",close);
    return()=>{document.body.style.overflow=previous;window.removeEventListener("keydown",close);};
  },[expanded]);
  const groups=useMemo(()=>new Map(data.groups.map(g=>[g.id,g])),[data.groups]);
  const guests=useMemo(()=>new Map(data.guests.map(g=>[g.id,g])),[data.guests]);
  const assignments=useMemo(()=>new Map(data.assignments.map(a=>[a.guest_id,a])),[data.assignments]);
  const invitations=useMemo(()=>new Map(data.invitations.map(i=>[i.guest_id,i])),[data.invitations]);
  const tables=useMemo(()=>new Map(data.tables.map(t=>[t.id,t])),[data.tables]);
  const byNumber=useMemo(()=>new Map(data.tables.filter(t=>/^mesa\s+\d+$/i.test(t.name.trim())).map(t=>[Number(t.name.trim().split(/\s+/).pop()),t])),[data.tables]);
  const party=data.guests.filter(g=>invitations.get(g.id)?.invited&&invitations.get(g.id)?.rsvp!=="declined");
  const isCaptain=(id:string,table?:string)=>data.captains.some(c=>c.guest_id===id&&c.table_id===(table??assignments.get(id)?.table_id));
  const sections=new Map<string,Guest[]>();
  for(const g of sortGuests(party,groups,"group_type",DEFAULT_GROUP_ORDER)){
    const a=assignments.get(g.id);
    if(!norm(name(g)+" "+(groups.get(g.group_id||"")?.name||"")).includes(norm(query)))continue;
    if(confirmed&&invitations.get(g.id)?.rsvp!=="confirmed")continue;
    if(filter==="unassigned"&&a)continue;
    if(filter==="unseated"&&a?.seat_number!=null)continue;
    if(!["all","unassigned","unseated"].includes(filter)&&a?.table_id!==filter)continue;
    const key=groups.get(g.group_id||"")?.name||"Sin categoría";
    sections.set(key,[...(sections.get(key)||[]),g]);
  }
  function start(e:React.DragEvent, id:string){
    if(busy||loading){e.preventDefault();return;}
    e.dataTransfer.setData("text/plain",id);e.dataTransfer.effectAllowed="move";setDrag(id);setSelected(id);
  }
  async function move(id:string,t:SeatingTable,n:number,target?:TableAssignment){
    if(!id||lock.current||loading||error||target?.guest_id===id)return;
    if(!party.some(g=>g.id===id))return;
    const source=assignments.get(id);
    if(target&&!source){setNotice("Para un invitado sin mesa, elegí una silla libre.");return;}
    if(target&&!confirm("¿Intercambiar los lugares de estas dos personas?"))return;
    if((source&&source.table_id!==t.id&&isCaptain(id,source.table_id)||target&&source?.table_id!==t.id&&isCaptain(target.guest_id,t.id))&&!confirm("El cambio afecta a un capitán. Revisá la designación en Capitanes de mesa. ¿Continuar?"))return;
    lock.current=true;setBusy(true);setNotice("");
    try{
      const db=createClient();
      const result=await db.rpc("wedding_move_seat",{p_wedding:wedding.id,p_guest:id,p_table:t.id,p_seat:n,p_expected_guest:target?.guest_id??null});
      if(result.error)throw result.error;
      await load();setSelected("");setNotice("Ubicación guardada.");
    }catch{await load();setNotice("No se pudo guardar el lugar. Actualizamos el plano; intentá nuevamente.");}
    finally{lock.current=false;setBusy(false);setDrag("");}
  }
  async function remove(){
    const a=assignments.get(selected);if(!a||lock.current||loading)return;
    if(!confirm("¿Dejar a esta persona sin mesa? No se eliminará de invitados."))return;
    lock.current=true;setBusy(true);
    try{const result=await createClient().from("table_assignments").delete().eq("id",a.id).eq("wedding_id",wedding.id).select("id").single();if(result.error)throw result.error;await load();setSelected("");setNotice("Lugar liberado.");}
    catch{await load();setNotice("No pudimos liberar el lugar.");}
    finally{lock.current=false;setBusy(false);}
  }
  const chosen=guests.get(selected);
  const control="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border border-[var(--line)] bg-white px-2.5 [font-size:13px] hover:bg-[var(--cream-2)] disabled:opacity-50";
  return <div className={expanded?"fixed inset-0 z-[100] flex flex-col gap-2 overflow-auto bg-[var(--cream)] p-3":"min-w-0 space-y-4"}>
    {!expanded&&<PageHeader eyebrow="Un lugar para cada persona" title="Plano del salón" description="Arrastrá a tus invitados a una silla o elegí un nombre y después su lugar. La distribución del salón es fija." actions={<Link href="/mesas" className={control}><ArrowLeft size={16}/> Volver a Mesas</Link>}/>}
    {expanded&&<div className="flex shrink-0 items-center justify-between gap-2"><h1 className="font-serif text-xl">Plano del salón</h1><button type="button" className={control} onClick={()=>setExpanded(false)}><Minimize size={16}/> Salir de pantalla completa</button></div>}
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-white p-3 text-sm">
      <span className="font-medium">{data.assignments.length} con mesa</span><span className="text-[var(--muted)]">· {party.filter(g=>!assignments.has(g.id)).length} sin mesa</span>
      <span className="ml-auto flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-[#647452]"/> Ocupada <span className="h-3 w-3 rounded-full border border-dashed border-[#8b887e]"/> Libre <Crown size={15} className="text-amber-600"/> Capitán</span>
      <button className={control} disabled={busy||loading} onClick={()=>void load()}><RefreshCw size={15}/> Actualizar</button>
    </div>
    {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{error}</p>}
    {notice&&<p role="status" className="rounded-xl bg-[var(--moss-soft)] p-3 text-sm">{notice}</p>}
    {chosen&&<div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm"><strong>{name(chosen)}</strong><span>Elegí una silla.</span><button className={control} onClick={()=>setSelected("")}><X size={14}/> Cancelar</button><button className={control} disabled={busy||!assignments.has(selected)} onClick={()=>void remove()}>Liberar lugar</button></div>}
    <div className={"grid min-w-0 gap-3 lg:grid-cols-[215px_minmax(0,1fr)] "+(expanded?"min-h-0 flex-1 items-stretch":"items-start")}>
      <aside className={"flex min-h-0 flex-col rounded-2xl border border-[var(--line)] bg-white p-2.5 "+(expanded?"lg:overflow-hidden":"")}>
        <h2 className="font-serif text-xl">Invitados</h2>
        <input aria-label="Buscar invitado" style={{fontSize:13,lineHeight:"18px"}} className="mt-2 w-full rounded-lg border border-[var(--line)] px-2 py-1.5" placeholder="Nombre o categoría…" value={query} onChange={e=>setQuery(e.target.value)}/>
        <select aria-label="Filtrar invitados" style={{fontSize:13,lineHeight:"18px"}} className="mt-2 w-full rounded-lg border border-[var(--line)] px-2 py-1.5" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todos los invitados</option><option value="unassigned">Sin mesa</option><option value="unseated">Sin silla</option>{data.tables.slice().sort((a,b)=>a.name.localeCompare(b.name,"es",{numeric:true})).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <label className="my-3 flex items-center gap-2 text-xs"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Solo confirmados</label>
        <div className={"min-h-0 space-y-2 overflow-auto "+(expanded?"max-h-40 lg:max-h-none lg:flex-1":"max-h-52 lg:max-h-[76vh]")}>
          {Array.from(sections,([label,list])=><section key={label}><h3 className="sticky top-0 z-10 rounded bg-[var(--cream-2)] px-2 py-1 text-[11px] font-semibold">{label} · {list.length}</h3>{list.map(g=>{const a=assignments.get(g.id);return <button type="button" key={g.id} draggable={!busy&&!loading} disabled={busy||loading} onDragStart={e=>start(e,g.id)} onDragEnd={()=>setDrag("")} onClick={()=>setSelected(g.id===selected?"":g.id)} style={{fontSize:12,lineHeight:"15px"}} className={"my-0.5 flex w-full items-center gap-1 rounded-md border px-1.5 py-1 text-left "+(selected===g.id?"border-amber-500 bg-amber-50":"border-[var(--line)] bg-[var(--cream)]")}><GripVertical size={13} className="shrink-0"/><span className="min-w-0 flex-1"><strong className="block break-words" style={{fontSize:12,lineHeight:"15px"}}>{name(g)} {isCaptain(g.id)&&"♛"}</strong><span className="block text-[var(--muted)]" style={{fontSize:10,lineHeight:"13px"}}>{a?(tables.get(a.table_id)?.name||"Mesa")+(a.seat_number?" · Silla "+a.seat_number:""):"Sin mesa"} · {invitations.get(g.id)?.rsvp==="confirmed"?"Confirmado":"Por confirmar"}</span></span></button>})}</section>)}
          {!sections.size&&<p className="text-sm text-[var(--muted)]">No hay invitados con este filtro.</p>}
        </div>
      </aside>
      <section className={"flex min-w-0 flex-col rounded-2xl border border-[var(--line)] bg-white p-2 "+(expanded?"min-h-[400px] lg:min-h-0":"")}>
        <div className="flex flex-wrap items-center gap-2 p-2">
          <button className={control} aria-label="Alejar" onClick={()=>setZoom(z=>Math.max(.15,z-.10))}><Minus size={16}/></button>
          <span className="w-12 text-center text-xs tabular-nums">{Math.round(zoom*100)}%</span>
          <button className={control} aria-label="Acercar" onClick={()=>setZoom(z=>Math.min(2,z+.10))}><Plus size={16}/></button>
          <button className={control} onClick={fit}><Maximize size={15}/> Ajustar</button>
          <button className={control} onClick={()=>setExpanded(v=>!v)}>{expanded?<Minimize size={15}/>:<Maximize size={15}/>} {expanded?"Salir de pantalla completa":"Pantalla completa"}</button>
          <span className="text-xs text-[var(--muted)]">{busy?"Guardando…":loading?"Cargando…":"Desplazá el plano con las barras o los dedos."}</span>
        </div>
        <div ref={viewport} className={"relative overflow-auto rounded-xl border border-[var(--line)] bg-[#faf8f2] "+(expanded?"min-h-[300px] flex-1":"h-[80dvh] min-h-[420px]")}>
          <div style={{width:W*S*zoom,height:H*S*zoom,position:"relative",overflow:"hidden",margin:"auto"}}>
            <div style={{position:"absolute",width:W*S,height:H*S,transform:"scale("+zoom+")",transformOrigin:"top left",backgroundImage:"linear-gradient(#e8e3d955 1px,transparent 1px),linear-gradient(90deg,#e8e3d955 1px,transparent 1px)",backgroundSize:"33px 33px"}}>
              <svg width={W*S} height={H*S} viewBox={"0 0 "+W+" "+H} className="absolute inset-0 pointer-events-none" aria-label="Distribución fija del salón">
                <rect x="4" y="4" width="1117" height="842" rx="3" fill="none" stroke="#a49b8c" strokeWidth="2"/>
                <rect x="365" y="100" width="312" height="452" fill="#f4efe5" stroke="#b9ab98" strokeWidth="2" strokeDasharray="10 8"/>
                <text x="521" y="323" textAnchor="middle" fill="#776b5c" fontSize="16" fontFamily="serif">PISTA DE BAILE</text>
                <path d="M355 566H685V501 M337 705V846 M76 0V26H684" stroke="#a49b8c" strokeWidth="8" fill="none"/>
                <path d="M75 258 A77 77 0 0 1 75 412 Z" fill="#e2d6c3" stroke="#a78e77" strokeWidth="1.5"/><text x="109" y="338" textAnchor="middle" fill="#6f4b43" fontSize="11">Novios</text>
                <circle cx="55" cy="297" r="13" fill="#733c46"/><circle cx="55" cy="375" r="13" fill="#733c46"/>
                <rect x="623" y="48" width="73" height="35" rx="4" fill="#dfd6c6" stroke="#a49b8c"/><text x="659" y="70" textAnchor="middle" fontSize="12" fill="#675b50">DJ</text>
                <rect x="846" y="8" width="151" height="68" rx="3" fill="#e5dfd3" stroke="#a49b8c"/>
                <rect x="659" y="773" width="278" height="58" rx="4" fill="#e5dfd3" stroke="#a49b8c"/><rect x="943" y="593" width="57" height="240" rx="4" fill="#e5dfd3" stroke="#a49b8c"/>
                <text x="795" y="806" textAnchor="middle" fill="#776b5c" fontSize="12">Sillón</text><text x="971" y="716" textAnchor="middle" fill="#776b5c" fontSize="12" transform="rotate(-90 971 716)">Sillón</text>
                <circle cx="805" cy="722" r="22" fill="#e5dfd3" stroke="#a49b8c"/><circle cx="890" cy="706" r="22" fill="#e5dfd3" stroke="#a49b8c"/><circle cx="872" cy="681" r="22" fill="#e5dfd3" stroke="#a49b8c"/>
                <path d="M418 845V767Q495 767 495 845 M637 845V767Q560 767 560 845" stroke="#a49b8c" strokeDasharray="4 4" fill="none"/><text x="528" y="824" textAnchor="middle" fontSize="12" fill="#776b5c">Entrada</text>
              </svg>
              {positions.map(([num,x,y])=>{const t=byNumber.get(num);const list=data.assignments.filter(a=>a.table_id===t?.id);return <div key={num}>
                <div className="absolute flex flex-col items-center justify-center rounded-full border-2 border-[#b9a38b] bg-[#e8deca] text-[#544637] shadow-sm" style={{left:(x-35)*S,top:(y-35)*S,width:70*S,height:70*S}}><span className="font-serif text-3xl">{num}</span><span className="text-xs">{t?list.length+"/"+t.capacity:"Sin mesa"}</span></div>
                {Array.from({length:10},(_,i)=>{const n=i+1;const angle=-Math.PI/2+i*Math.PI/5;const sx=x+Math.cos(angle)*54,sy=y+Math.sin(angle)*54;const dx=Math.cos(angle)*23*S,dy=Math.sin(angle)*23*S;let labelAngle=angle*180/Math.PI+90;if(labelAngle>90&&labelAngle<270)labelAngle+=180;const a=list.find(v=>v.seat_number===n);const g=a?guests.get(a.guest_id):undefined;const captain=!!g&&isCaptain(g.id,t?.id);const disabled=!t||n>t.capacity||busy||loading||!!error;return <button type="button" key={n} aria-label={"Mesa "+num+", silla "+n+": "+(g?name(g):"Libre")} title={g?name(g)+" · Silla "+n:"Silla "+n+" libre"} draggable={!!g&&!disabled} disabled={disabled} onDragStart={e=>{if(g)start(e,g.id)}} onDragEnd={()=>setDrag("")} onDragOver={e=>{if(drag&&!disabled){e.preventDefault();e.dataTransfer.dropEffect="move";}}} onDrop={e=>{e.preventDefault();const id=drag||e.dataTransfer.getData("text/plain");if(t)void move(id,t,n,a);setDrag("");}} onClick={()=>{if(selected&&selected!==g?.id&&t)void move(selected,t,n,a);else if(g)setSelected(g.id===selected?"":g.id);}} className={"absolute flex items-center justify-center rounded-full border-2 font-semibold transition hover:ring-4 hover:ring-amber-300 focus:ring-4 focus:ring-amber-300 "+(g?(captain?"border-amber-500 bg-[#f1dca1] text-[#795522]":"border-[#49583a] bg-[#647452] text-white"):"border-dashed border-[#a59c8d] bg-[#fbf8f2] text-[#8b8072]")+(selected===g?.id&&g?" ring-4 ring-amber-400":"")} style={{left:(sx-13)*S,top:(sy-13)*S,width:26*S,height:26*S,fontSize:14,lineHeight:1}}>
                  {g?<>{captain?<Crown size={22} strokeWidth={1.7}/>:<UserRound size={22} strokeWidth={1.6}/>}<span className="absolute whitespace-nowrap text-[#39352e]" style={{left:"50%",top:"50%",transform:"translate(-50%,-50%) translate("+dx+"px,"+dy+"px) rotate("+labelAngle+"deg)",fontSize:15,lineHeight:1,fontWeight:600}}>{g.first_name}{g.first_name.trim()==="+"&&g.last_name?" "+g.last_name:""}</span></>:n}
                </button>})}
              </div>})}
            </div>
          </div>
        </div>
        <p className="p-2 text-xs text-[var(--muted)]">Plano esquemático fijo · 12 mesas de 10 sillas. Los nombres se leen alrededor de cada mesa, sin abreviaturas. Pasá sobre una silla para ver el nombre y apellido.</p>
        {data.tables.some(t=>!positions.some(([n])=>byNumber.get(n)?.id===t.id)||t.capacity!==10)&&<p className="p-2 text-xs text-[var(--burgundy)]">Hay mesas cuyo nombre o capacidad no coincide con el plano fijo. Revisá la configuración en Mesas.</p>}
      </section>
    </div>
  </div>;
}
