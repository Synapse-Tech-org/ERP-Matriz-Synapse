import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const hanken = localFont({
  src: "./fonts/HankenGrotesk-Variable.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--fonte-hanken",
});

export const metadata: Metadata = {
  title: "Formulário Synapse",
  description: "Vamos construir seu CRM juntos.",
  other: {
    "claude:search":
      "Mockup interativo de um formulário de implantação de CRM com assistente de IA. O cliente responde uma pergunta por tela, em capítulos, e vê uma prévia do CRM se montando ao lado, com demonstrações animadas de cada opção. Visual claro e acolhedor em azul e roxo, parecido com um onboarding guiado ou um questionário conversacional.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f7f5f1",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={hanken.variable}>
      <body>{children}</body>
    </html>
  );
}
