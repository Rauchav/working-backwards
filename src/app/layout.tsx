import type { Metadata } from "next";
import { Nunito } from "next/font/google";
import "./globals.css";

const nunito = Nunito({ variable: "--font-nunito", subsets: ["latin"], weight: ["400", "600", "700", "800", "900"] });

export const metadata: Metadata = {
  title: "Working Backwards",
  description: "Valida ideas de negocio en equipo con el método Working Backwards (PR/FAQ).",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" className={nunito.variable}>
      <body className="min-h-dvh antialiased">
        {children}
        <footer className="mx-auto max-w-3xl px-4 py-8 text-center text-xs text-muted-foreground">
          Privacidad: tus respuestas solo las ven los participantes de esta idea, después de publicarse la matriz. Si se usa
          el asistente de IA, los textos se envían a la API de Anthropic para su análisis.{" "}
          <a className="underline" href="/ayuda/privacidad">Más información</a>
        </footer>
      </body>
    </html>
  );
}
