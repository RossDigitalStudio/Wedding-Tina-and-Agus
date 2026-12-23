import { ArrowUpRight, ExternalLink, Heart, MailOpen, Sparkles } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/planner/page-header";

const invitationUrl = "https://agustina-y-agustin-2027.vercel.app";

export default function InvitationPage() {
  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        eyebrow="Un mensaje muy especial"
        title="Nuestra invitación"
        description="Una pequeña vista de la invitación que recibirán nuestros invitados. Abrila para recorrer el mapa y ver todas sus animaciones."
      />
      <Link href="/invitacion/respuestas" className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-white p-4 transition hover:bg-[var(--moss-soft)]"><span className="flex items-center gap-3"><MailOpen size={22} className="text-[var(--moss)]"/><span><span className="block font-semibold">Ver respuestas</span><span className="block text-xs text-[var(--muted)]">Confirmaciones, acompañantes y mensajes</span></span></span><ArrowUpRight size={19}/></Link>
      <section className="overflow-hidden rounded-3xl border border-[var(--line)] bg-white shadow-sm">
        <div className="grid lg:grid-cols-[minmax(0,1.15fr)_minmax(300px,0.85fr)]">
          <div className="relative flex min-h-[380px] items-center justify-center overflow-hidden bg-[#e6d5ae] px-5 py-12 sm:min-h-[490px] sm:p-12">
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-cover bg-center opacity-60"
              style={{ backgroundImage: "url('https://agustina-y-agustin-2027.vercel.app/cover.webp')" }}
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#f8f0da]/50 via-transparent to-[#473823]/30" />
            <div className="relative w-full max-w-[370px] rotate-[-2deg] border border-[#795a3d]/40 bg-[#f5e7c5]/90 px-6 py-11 text-center shadow-[0_20px_65px_rgba(48,28,13,0.28)] backdrop-blur-[2px] sm:px-10">
              <Sparkles className="mx-auto mb-5 text-[#75523c]" size={22} strokeWidth={1.3} />
              <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-[#75523c]">El mapa de nuestro destino</p>
              <div className="mx-auto my-5 h-px w-24 bg-[#967657]/50" />
              <h2 className="font-serif text-4xl leading-tight text-[#422d24] sm:text-5xl">Agustina <span className="text-3xl">&</span> Agustín</h2>
              <p className="mt-5 font-serif text-lg text-[#624a39]">23 de octubre de 2027</p>
              <p className="mt-7 text-xs italic text-[#75523c]">Una aventura que comienza para siempre</p>
            </div>
          </div>
          <div className="flex flex-col justify-center gap-5 p-6 sm:p-9">
            <span className="inline-flex w-fit items-center gap-2 rounded-full bg-[var(--moss-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--moss-dark)]"><Heart size={14} /> Nuestra historia</span>
            <h3 className="font-serif text-3xl leading-tight">La magia está en camino</h3>
            <p className="text-sm leading-7 text-[var(--muted)]">La invitación digital está inspirada en el Mapa del Merodeador. Al abrirla vas a descubrir los pliegues, los detalles de la celebración y el formulario para confirmar asistencia.</p>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--cream)] p-4">
              <p className="flex items-center gap-2 text-sm font-semibold"><MailOpen size={17} className="text-[var(--moss)]" /> Vista previa</p>
              <p className="mt-1 text-xs leading-5 text-[var(--muted)]">Esta es una representación visual. Para ver el diseño real, las transiciones y el contenido interactivo, abrí la invitación completa.</p>
            </div>
            <a href={invitationUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--ink)] px-5 py-3 text-center text-sm font-semibold text-white transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--moss)]">
              Abrir invitación completa <ArrowUpRight size={18} />
            </a>
            <a href={invitationUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 break-all text-center text-xs text-[var(--muted)] underline underline-offset-4">
              {invitationUrl} <ExternalLink size={13} className="shrink-0" />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
