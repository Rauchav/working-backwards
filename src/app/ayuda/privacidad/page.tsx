import { AppHeader } from "@/components/app-header";

export default function PrivacyPage() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto max-w-2xl space-y-3 px-4 py-8">
        <h1 className="text-2xl font-black text-navy">Privacidad</h1>
        <ul className="list-disc space-y-2 pl-5">
          <li>Cada idea está aislada: solo sus participantes aprobados ven su contenido.</li>
          <li>Tus respuestas son ciegas: nadie (tampoco el Consolidador) las lee antes del cierre de entregas, y el resto del equipo solo cuando se publica la matriz.</li>
          <li>Si el equipo usa el asistente de IA, los textos de la fase se envían a la API de Anthropic para proponer la consolidación. Claude solo propone; las personas deciden.</li>
          <li>No guardamos el texto de tus respuestas en los registros técnicos.</li>
          <li>Si algún participante no está de acuerdo con el uso de IA, la consolidación se hace a mano.</li>
        </ul>
      </main>
    </>
  );
}
