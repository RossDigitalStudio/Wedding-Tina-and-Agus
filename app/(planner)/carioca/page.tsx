"use client";

import Link from "next/link";
import { PartyPopper, ShoppingBag, TableProperties, Sparkles, Plus, Pencil, Trash2, Loader2, CheckCircle2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/planner/page-header";
import { useWedding } from "@/components/planner/wedding-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { createClient } from "@/lib/supabase/client";
import type { SeatingTable } from "@/lib/types";

type ItemCategory = "shopping" | "cotillon";
type Item = { id:string; category:ItemCategory; name:string; quantity:number; purchased:number; unit_price:number|null; notes:string };
type Station = { id:string; name:string; notes:string; ready:boolean };
type Allocation = { id:string; item_id:string; table_id:string|null; station_id:string|null; quantity:number };
type Tab = "shopping"|"cotillon"|"tables"|"extras";
type Editor = { kind:"item"; id?:string } | { kind:"station"; id?:string } | { kind:"allocation"; id?:string; destination:"table"|"station" };
const emptyItem = {category:"shopping" as ItemCategory,name:"",quantity:"1",purchased:"0",unit_price:"",notes:""};
const emptyStation = {name:"",notes:"",ready:false};
const emptyAllocation = {item_id:"",target:"",quantity:"1"};
const validQuantity = (n:number,min=1)=>Number.isInteger(n)&&n>=min&&n<=100000;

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

export default function CariocaPage(){
  const {wedding}=useWedding();
  const [items,setItems]=useState<Item[]>([]);
  const [stations,setStations]=useState<Station[]>([]);
  const [allocations,setAllocations]=useState<Allocation[]>([]);
  const [tables,setTables]=useState<SeatingTable[]>([]);
  const [tab,setTab]=useState<Tab>("shopping");
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [formError,setFormError]=useState("");
  const [editor,setEditor]=useState<Editor|null>(null);
  const [itemDraft,setItemDraft]=useState(emptyItem);
  const [stationDraft,setStationDraft]=useState(emptyStation);
  const [allocationDraft,setAllocationDraft]=useState(emptyAllocation);
  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try{
      const db=createClient();
      const [i,s,a,t]=await Promise.all([
        db.from("carioca_items").select("*").eq("wedding_id",wedding.id).order("name"),
        db.from("carioca_stations").select("*").eq("wedding_id",wedding.id).order("name"),
        db.from("carioca_allocations").select("*").eq("wedding_id",wedding.id),
        db.from("seating_tables").select("*").eq("wedding_id",wedding.id).order("sort_order").order("name")
      ]);
      if([i,s,a,t].some(r=>r.error))throw new Error("load");
      setItems((i.data||[]) as Item[]);setStations((s.data||[]) as Station[]);setAllocations((a.data||[]) as Allocation[]);setTables((t.data||[]) as SeatingTable[]);
    }catch{setError("No pudimos cargar los detalles de fiesta. Reintentá.");}finally{setLoading(false);}
  },[wedding.id]);
  useEffect(()=>{void Promise.resolve().then(load);},[load]);
  const busy=saving||loading||!!error;
  const money=(n:number)=>new Intl.NumberFormat("es-AR",{style:"currency",currency:wedding.currency||"ARS",maximumFractionDigits:2}).format(n);
  const used=(id:string)=>allocations.filter(a=>a.item_id===id).reduce((s,a)=>s+a.quantity,0);
  const unpriced=items.filter(i=>i.unit_price===null).length;
  const budget=items.reduce((s,i)=>s+i.quantity*(i.unit_price??0),0);
  const visibleItems=items.filter(i=>i.category===tab);
  const categoryBudget=visibleItems.reduce((s,i)=>s+i.quantity*(i.unit_price??0),0);
  const categoryUnpriced=visibleItems.filter(i=>i.unit_price===null).length;
  const remaining=items.reduce((s,i)=>s+Math.max(0,i.quantity-i.purchased),0);
  const over=items.filter(i=>used(i.id)>i.quantity);
  const itemMap=new Map(items.map(i=>[i.id,i]));
  function openItem(item?:Item){
    setItemDraft(item?{category:item.category,name:item.name,quantity:String(item.quantity),purchased:String(item.purchased),unit_price:item.unit_price===null?"":String(item.unit_price),notes:item.notes}:{...emptyItem,category:tab==="cotillon"?"cotillon":"shopping"});
    setFormError("");setEditor({kind:"item",id:item?.id});
  }
  function openStation(station?:Station){
    setStationDraft(station?{name:station.name,notes:station.notes,ready:station.ready}:{...emptyStation});setFormError("");setEditor({kind:"station",id:station?.id});
  }
  function openAllocation(destination:"table"|"station",target="",allocation?:Allocation){
    setAllocationDraft(allocation?{item_id:allocation.item_id,target:allocation.table_id||allocation.station_id||"",quantity:String(allocation.quantity)}:{...emptyAllocation,target});
    setFormError("");setEditor({kind:"allocation",destination,id:allocation?.id});
  }
  async function save(e:React.FormEvent){
    e.preventDefault();if(!editor||busy)return;
    setFormError("");
    const db=createClient();setSaving(true);setNotice("");
    try{
      if(editor.kind==="item"){
        const quantity=Number(itemDraft.quantity),purchased=Number(itemDraft.purchased),price=itemDraft.unit_price.trim()===""?null:Number(itemDraft.unit_price);
        if(!itemDraft.name.trim()||!validQuantity(quantity)||!validQuantity(purchased,0)||price!==null&&(!Number.isFinite(price)||price<0||price>999999999999.99||Math.abs(price*100-Math.round(price*100))>0.001)){setFormError("Revisá el nombre, las cantidades y el precio (hasta dos decimales).");return;}
        const payload={wedding_id:wedding.id,category:itemDraft.category,name:itemDraft.name.trim(),quantity,purchased,unit_price:price,notes:itemDraft.notes.trim()};
        const r=editor.id?await db.from("carioca_items").update(payload).eq("wedding_id",wedding.id).eq("id",editor.id).select("id").single():await db.from("carioca_items").insert(payload).select("id").single();
        if(r.error||!r.data)throw new Error("item");
      }else if(editor.kind==="station"){
        if(!stationDraft.name.trim()){setFormError("Ingresá el nombre del extra o estación.");return;}
        const payload={wedding_id:wedding.id,name:stationDraft.name.trim(),notes:stationDraft.notes.trim(),ready:stationDraft.ready};
        const r=editor.id?await db.from("carioca_stations").update(payload).eq("wedding_id",wedding.id).eq("id",editor.id).select("id").single():await db.from("carioca_stations").insert(payload).select("id").single();
        if(r.error||!r.data)throw new Error("station");
      }else{
        const quantity=Number(allocationDraft.quantity),itemId=allocationDraft.item_id;
        if(!itemMap.has(itemId)||!validQuantity(quantity)||!allocationDraft.target){setFormError("Elegí un artículo, un destino y una cantidad válida.");return;}
        const all=editor.destination==="table"&&allocationDraft.target==="all"&&!editor.id;
        const destinations=editor.destination==="table"?tables:stations;
        const matches=(a:Allocation,id:string)=>a.item_id===itemId&&(editor.destination==="table"?a.table_id:a.station_id)===id&&a.id!==editor.id;
        const targets=all?tables.filter(t=>!allocations.some(a=>matches(a,t.id))).map(t=>t.id):[allocationDraft.target];
        if(!targets.length){setFormError("Este artículo ya está distribuido en todas las mesas.");return;}
        if(targets.some(id=>!destinations.some(t=>t.id===id)||allocations.some(a=>matches(a,id)))){setFormError("Este artículo ya está en el destino elegido o el destino no existe. Editá su cantidad existente.");return;}
        const payload=targets.map(id=>({wedding_id:wedding.id,item_id:itemId,quantity,table_id:editor.destination==="table"?id:null,station_id:editor.destination==="station"?id:null}));
        const r=editor.id?await db.from("carioca_allocations").update(payload[0]).eq("id",editor.id).eq("wedding_id",wedding.id).select("id").single():await db.from("carioca_allocations").insert(payload).select("id");
        if(r.error||!r.data)throw new Error("allocation");
      }
      if(editor.kind==="item")setTab(itemDraft.category);
      setEditor(null);setNotice("Cambios guardados.");await load();
    }catch{setFormError("No pudimos guardar los cambios. Revisá los datos e intentá nuevamente.");}
    finally{setSaving(false);}
  }
  async function remove(table:"carioca_items"|"carioca_stations"|"carioca_allocations",id:string,label:string){
    const message=table==="carioca_items"?" También se quitará su distribución.":table==="carioca_stations"?" Los artículos distribuidos aquí quedarán disponibles nuevamente.":"";
    if(busy||!confirm(`¿Eliminar "${label}"?${message}`))return;
    setSaving(true);setNotice("");
    try{const r=await createClient().from(table).delete().eq("wedding_id",wedding.id).eq("id",id).select("id").single();if(r.error)throw r.error;setNotice("Eliminado.");await load();}
    catch{setNotice("No pudimos eliminarlo.");}finally{setSaving(false);}
  }
  function allocationRows(destination:"table"|"station",id:string){
    const rows=allocations.filter(a=>(destination==="table"?a.table_id:a.station_id)===id).sort((a,b)=>(itemMap.get(a.item_id)?.name||"").localeCompare(itemMap.get(b.item_id)?.name||"","es"));
    const cost=rows.reduce((sum,a)=>sum+a.quantity*(itemMap.get(a.item_id)?.unit_price??0),0);
    const missingPrice=rows.filter(a=>itemMap.get(a.item_id)?.unit_price==null).length;
    return rows.length?<div className="space-y-1">{rows.map(a=><div key={a.id} className="flex items-center gap-2 rounded-lg bg-[var(--cream)] px-2 py-1.5 text-sm"><span className="shrink-0 rounded-md bg-white px-2 py-1 font-semibold tabular-nums">{a.quantity}</span><span className="min-w-0 flex-1 break-words">{itemMap.get(a.item_id)?.name||"Artículo"}</span><Button size="sm" variant="ghost" className="h-8 w-8 p-0" aria-label="Editar cantidad" disabled={busy} onClick={()=>openAllocation(destination,id,a)}><Pencil size={14}/></Button><Button size="sm" variant="ghost" className="h-8 w-8 p-0" aria-label="Quitar artículo" disabled={busy} onClick={()=>void remove("carioca_allocations",a.id,itemMap.get(a.item_id)?.name||"Artículo")}><Trash2 size={14}/></Button></div>)}<div className="flex flex-wrap justify-between gap-2 border-t border-[var(--line)] pt-2 text-xs"><span className="text-[var(--muted)]">Valor distribuido{missingPrice?" · parcial":""}</span><span className="font-semibold">{missingPrice===rows.length?"—":money(cost)}</span></div></div>:<p className="py-2 text-sm text-[var(--muted)]">Todavía no hay artículos asignados.</p>;
  }
  const title=editor?.kind==="item"?(editor.id?"Editar compra":"Nueva compra"):editor?.kind==="station"?(editor.id?"Editar extra":"Nuevo extra o estación"):"Distribuir artículo";
  const priceText=itemDraft.unit_price.trim()===""?"Sin precio":money((Number(itemDraft.quantity)||0)*(Number(itemDraft.unit_price)||0));
  return <div className="min-w-0 space-y-5">
    <PageHeader eyebrow="Que la fiesta no pare" title="Detalles de fiesta" description="Organizá todo lo que quieren comprar, el cotillón, los detalles de cada mesa y los espacios especiales." actions={<Button disabled={busy} onClick={()=>{if(tab!=="cotillon")setTab("shopping");openItem();}}><Plus size={16}/> Nuevo artículo</Button>}/>
    <Card className="bg-[var(--ink)] p-5 text-white"><div className="flex items-center gap-3"><PartyPopper size={30} className="text-[#c7d1b7]"/><div><p className="text-xs text-white/70">Todo listo para celebrar</p><h2 className="font-serif text-2xl">Cada detalle hace la fiesta</h2></div></div><p className="mt-3 text-sm text-white/75">Un inventario compartido para planificar compras, cotillón y extras, y distribuir los artículos sin duplicar el presupuesto.</p></Card>
    {notice?<p role="status" className="rounded-xl bg-[var(--moss-soft)] p-3 text-sm">{notice}</p>:null}
    {error?<Card className="p-4"><p role="alert">{error}</p><Button onClick={()=>void load()}>Reintentar</Button></Card>:null}
    {loading?<p role="status" className="flex gap-2 text-sm"><Loader2 size={16} className="animate-spin"/> Actualizando…</p>:null}
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[{label:"Artículos",value:items.length},{label:"Unidades por comprar",value:remaining},{label:"Mesas con cotillón",value:new Set(allocations.filter(a=>a.table_id).map(a=>a.table_id)).size+" / "+tables.length},{label:"Presupuesto estimado",value:!items.length||unpriced===items.length?"—":money(budget)}].map(s=><Card key={s.label} className="min-w-0 p-4"><p className="text-xs text-[var(--muted)]">{s.label}</p><p className="mt-2 break-words text-lg font-semibold sm:text-xl">{loading||error?"—":s.value}</p>{s.label==="Presupuesto estimado"&&unpriced>0?<p className="mt-1 text-[10px] text-[var(--muted)]">{unpriced} sin precio · total parcial</p>:null}</Card>)}</div>
    {over.length>0&&!loading&&!error?<p role="alert" className="rounded-xl bg-[var(--burgundy-soft)] p-3 text-sm text-[var(--burgundy)]">Revisá {over.length} artículo(s): hay más unidades distribuidas que las previstas para comprar.</p>:null}
    <div role="group" aria-label="Apartados de detalles de fiesta" className="flex flex-wrap gap-2">{([{key:"shopping",label:"Compras",icon:ShoppingBag},{key:"cotillon",label:"Cotillón general",icon:PartyPopper},{key:"tables",label:"Cotillón por mesa",icon:TableProperties},{key:"extras",label:"Extras y estaciones",icon:Sparkles}] as const).map(({key,label,icon:Icon})=><Button key={key} variant={tab===key?"primary":"secondary"} aria-pressed={tab===key} onClick={()=>setTab(key)}><Icon size={16}/>{label}</Button>)}</div>
    {!error&&(tab==="shopping"||tab==="cotillon")?<section className="min-w-0 max-w-full space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-serif text-2xl">{tab==="shopping"?"Lista de compras":"Cotillón general"}</h2><p className="mt-1 text-sm text-[var(--muted)]">{tab==="shopping"?"Artículos y materiales para la fiesta.":"Inventario de cotillón para repartir en mesas, pista o estaciones."}</p></div><Button variant="secondary" disabled={busy} onClick={()=>openItem()}><Plus size={16}/> Agregar artículo</Button></div>
      <Card className="flex flex-wrap items-center justify-between gap-3 bg-[var(--moss-soft)] p-4"><div><h3 className="font-semibold">Subtotal estimado</h3><p className="text-xs text-[var(--muted)]">{visibleItems.length} artículos · {visibleItems.reduce((s,i)=>s+i.quantity,0)} unidades{categoryUnpriced?" · "+categoryUnpriced+" sin precio":""}</p></div><p className="text-xl font-semibold">{loading||!visibleItems.length||categoryUnpriced===visibleItems.length?"—":money(categoryBudget)}</p></Card>
      {!visibleItems.length&&!loading?<Card className="p-4 text-sm text-[var(--muted)]">{tab==="shopping"?"Agregá lo que quieren comprar: decoración, materiales, accesorios u otros detalles.":"Agregá anteojos, pulseras luminosas, tatuajes y otros artículos de cotillón."}</Card>:null}
      <div className="grid min-w-0 w-full grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{visibleItems.map(i=>{const allocated=used(i.id);return <Card key={i.id} className="min-w-0 max-w-full overflow-hidden space-y-3 p-4"><div className="flex items-start justify-between gap-2"><h3 className="min-w-0 break-words font-serif text-xl">{i.name}</h3><div className="flex shrink-0"><Button size="sm" variant="ghost" aria-label={"Editar "+i.name} disabled={busy} onClick={()=>openItem(i)}><Pencil size={15}/></Button><Button size="sm" variant="ghost" aria-label={"Eliminar "+i.name} disabled={busy} onClick={()=>void remove("carioca_items",i.id,i.name)}><Trash2 size={15}/></Button></div></div>
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--cream)] p-3">{[{label:"A comprar (plan)",value:i.quantity},{label:"Ya comprados",value:i.purchased},{label:"Distribuidos",value:allocated},{label:allocated>i.quantity?"Faltan para distribuir":"Sin destino asignado",value:Math.abs(i.quantity-allocated)}].map(x=><div key={x.label}><p className="text-xs text-[var(--muted)]">{x.label}</p><p className="font-semibold">{x.value}</p></div>)}</div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>Precio unitario</span><span>{i.unit_price===null?"Sin cargar":money(i.unit_price)}</span></div><div className="flex flex-wrap justify-between gap-2 border-t border-[var(--line)] pt-2"><span className="text-sm font-medium">Total estimado</span><span className="font-semibold">{i.unit_price===null?"—":money(i.quantity*i.unit_price)}</span></div>
        {allocated>i.quantity?<p className="text-xs text-[var(--burgundy)]">Distribución superior al plan de compra.</p>:null}<NotePreview note={i.notes}/></Card>;})}</div>
    </section>:null}
    {!error&&tab==="tables"?<section className="min-w-0 max-w-full space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-serif text-2xl">Cotillón por mesa</h2><p className="text-sm text-[var(--muted)]">Elegí artículos del inventario. Podés distribuirlos a una mesa o a todas las que aún no tengan ese artículo.</p></div><Button disabled={busy||!items.length||!tables.length} onClick={()=>openAllocation("table","all")}><Plus size={16}/> Distribuir a mesas</Button></div><Link href="/mesas" className="text-sm text-[var(--moss-dark)] underline">Ver organización de mesas</Link>
      {!items.length&&!loading?<p className="text-sm text-[var(--muted)]">Primero agregá artículos en Compras o Cotillón general.</p>:null}
      <div className="grid min-w-0 w-full grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{tables.map(t=><Card key={t.id} className="min-w-0 max-w-full overflow-hidden space-y-3 p-4"><div className="flex items-center justify-between gap-2"><h3 className="break-words font-serif text-xl">{t.name}</h3><span className="text-xs text-[var(--muted)]">{allocations.filter(a=>a.table_id===t.id).reduce((s,a)=>s+a.quantity,0)} unidades</span></div>{allocationRows("table",t.id)}<Button size="sm" variant="secondary" disabled={busy||!items.length} className="w-full" onClick={()=>openAllocation("table",t.id)}><Plus size={15}/> Agregar artículo</Button></Card>)}</div>
    </section>:null}
    {!error&&tab==="extras"?<section className="min-w-0 max-w-full space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-serif text-2xl">Extras y estaciones</h2><p className="text-sm text-[var(--muted)]">Prepará una mesa de tattoos, una canasta de cotillón suelto o cualquier espacio especial.</p></div><Button disabled={busy} onClick={()=>openStation()}><Plus size={16}/> Nuevo extra</Button></div>
      {!stations.length&&!loading?<Card className="p-4 text-sm text-[var(--muted)]">Todavía no hay extras. Podés crear estaciones y sumar artículos o simplemente registrar sus instrucciones.</Card>:null}
      <div className="grid min-w-0 w-full grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{stations.map(s=><Card key={s.id} className="min-w-0 max-w-full overflow-hidden space-y-3 p-4"><div className="flex justify-between gap-2"><div className="min-w-0"><h3 className="break-words font-serif text-xl">{s.name}</h3><p className="mt-1 flex items-center gap-1 text-xs text-[var(--muted)]">{s.ready?<><CheckCircle2 size={13}/> Preparado</>:"Por preparar"}</p></div><div className="flex shrink-0"><Button size="sm" variant="ghost" disabled={busy} aria-label={"Editar "+s.name} onClick={()=>openStation(s)}><Pencil size={15}/></Button><Button size="sm" variant="ghost" disabled={busy} aria-label={"Eliminar "+s.name} onClick={()=>void remove("carioca_stations",s.id,s.name)}><Trash2 size={15}/></Button></div></div><NotePreview note={s.notes}/>{allocationRows("station",s.id)}<Button size="sm" variant="secondary" disabled={busy||!items.length} className="w-full" onClick={()=>openAllocation("station",s.id)}><Plus size={15}/> Agregar artículo</Button></Card>)}</div>
    </section>:null}
    <Modal open={!!editor} onClose={()=>{if(!saving)setEditor(null);}} title={title} size="sm"><form className="space-y-4" onSubmit={save}>{formError?<p role="alert" className="text-sm text-red-600">{formError}</p>:null}
      {editor?.kind==="item"?<><Field label="Categoría"><Select value={itemDraft.category} onChange={e=>setItemDraft(d=>({...d,category:e.target.value as ItemCategory}))}><option value="shopping">Compras generales</option><option value="cotillon">Cotillón</option></Select></Field><Field label="Nombre"><Input required maxLength={120} value={itemDraft.name} onChange={e=>setItemDraft(d=>({...d,name:e.target.value}))}/></Field><div className="grid grid-cols-2 gap-3"><Field label="Cantidad prevista"><Input required type="number" min={1} max={100000} value={itemDraft.quantity} onChange={e=>setItemDraft(d=>({...d,quantity:e.target.value}))}/></Field><Field label="Ya comprados"><Input required type="number" min={0} max={100000} value={itemDraft.purchased} onChange={e=>setItemDraft(d=>({...d,purchased:e.target.value}))}/></Field></div><Field label={`Precio unitario (${wedding.currency||"ARS"})`}><Input type="number" min={0} max={999999999999.99} step="0.01" value={itemDraft.unit_price} placeholder="Sin precio" onChange={e=>setItemDraft(d=>({...d,unit_price:e.target.value}))}/></Field><div className="rounded-xl bg-[var(--moss-soft)] p-3 text-sm font-semibold">Total estimado: {priceText}</div><Field label="Notas / proveedor / enlace"><Textarea rows={1} className="min-h-10 w-full min-w-0 resize-y" value={itemDraft.notes} onChange={e=>setItemDraft(d=>({...d,notes:e.target.value}))}/></Field></>:null}
      {editor?.kind==="station"?<><Field label="Nombre"><Input required maxLength={120} value={stationDraft.name} placeholder="Ej. Mesa de tattoos" onChange={e=>setStationDraft(d=>({...d,name:e.target.value}))}/></Field><Field label="Detalles / ubicación / instrucciones"><Textarea rows={1} className="min-h-10 w-full min-w-0 resize-y" value={stationDraft.notes} onChange={e=>setStationDraft(d=>({...d,notes:e.target.value}))}/></Field><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={stationDraft.ready} onChange={e=>setStationDraft(d=>({...d,ready:e.target.checked}))}/> Ya preparado</label></>:null}
      {editor?.kind==="allocation"?<><Field label="Artículo"><Select required value={allocationDraft.item_id} onChange={e=>setAllocationDraft(d=>({...d,item_id:e.target.value}))}><option value="">Elegir artículo</option>{items.map(i=><option key={i.id} value={i.id}>{i.name} · {i.quantity-used(i.id)} sin asignar</option>)}</Select></Field><Field label={editor.destination==="table"?"Mesa de destino":"Estación de destino"}><Select required value={allocationDraft.target} onChange={e=>setAllocationDraft(d=>({...d,target:e.target.value}))}><option value="">Elegir destino</option>{editor.destination==="table"&&!editor.id?<option value="all">Todas las mesas sin este artículo</option>:null}{(editor.destination==="table"?tables:stations).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field><Field label={allocationDraft.target==="all"?"Cantidad por mesa":"Cantidad a asignar"}><Input required type="number" min={1} max={100000} value={allocationDraft.quantity} onChange={e=>setAllocationDraft(d=>({...d,quantity:e.target.value}))}/></Field><p className="text-xs text-[var(--muted)]">La distribución usa el inventario compartido de Compras y Cotillón; no suma un segundo costo. Si faltan unidades, verás una advertencia.</p></>:null}
      <Button type="submit" className="w-full" disabled={busy||!editor}>{saving?<Loader2 size={16} className="animate-spin"/>:null}Guardar</Button></form></Modal>
  </div>;
}
