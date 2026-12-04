import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Working Backwards",
  description: "Valida ideas de negocio en equipo con el método Working Backwards (PR/FAQ).",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" className={`dark ${geist.variable} ${geistMono.variable}`}>
      <body className="min-h-dvh antialiased">
        {children}
        <footer className="mx-auto max-w-3xl px-4 py-8 text-center text-xs text-muted-foreground">
          Privacidad: tus respuestas solo las ven los participantes de esta idea, después de publicarse la matriz. Si se usa
          el asistente de IA, los textos se envían a la API de Anthropic para su análisis.{" "}
          <a className="underline underline-offset-4 hover:text-foreground" href="/ayuda/privacidad">Más información</a>
        </footer>
      </body>
    </html>
  );
}
