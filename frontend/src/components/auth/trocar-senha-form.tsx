"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { ErroDeApi } from "@/lib/api/errors";
import { sairDaSessao, trocarSenha } from "@/lib/auth/api";
import { useAuthStore } from "@/lib/auth/auth-store";
import { useTextos } from "@/lib/config/textos-provider";
import { PrimeiroAcesso } from "./primeiro-acesso";

/**
 * Alcançada de duas formas (E29): redirecionamento automático quando a senha é provisória
 * (AuthProvider) e item voluntário no menu do usuário. O aviso de "por que estou aqui" só aparece
 * no primeiro caso — quem troca por vontade própria já sabe o motivo.
 */
export function TrocarSenhaForm() {
  const { trocarSenha: textos, rodape } = useTextos();
  const router = useRouter();
  const precisaTrocarSenha = useAuthStore((estado) => estado.precisaTrocarSenha);

  const [senhaAtual, setSenhaAtual] = useState("");
  const [novaSenha, setNovaSenha] = useState("");
  const [confirmarSenha, setConfirmarSenha] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [mostrarPrimeiroAcesso, setMostrarPrimeiroAcesso] = useState(false);

  async function handleSubmit(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando || saindo) return;
    setErro(null);

    if (novaSenha !== confirmarSenha) {
      setErro(textos.erroConfirmacao);
      return;
    }

    setEnviando(true);
    try {
      await trocarSenha(senhaAtual, novaSenha);
      if (precisaTrocarSenha && textos.primeiroAcesso) {
        setSenhaAtual("");
        setNovaSenha("");
        setConfirmarSenha("");
        setMostrarPrimeiroAcesso(true);
      } else {
        router.push("/");
      }
    } catch (excecao) {
      if (excecao instanceof ErroDeApi && excecao.status === 400) {
        setErro(excecao.message);
      } else {
        setErro(textos.erroGenerico);
      }
    } finally {
      setEnviando(false);
    }
  }

  async function sair() {
    if (enviando || saindo) return;
    setSaindo(true);
    await sairDaSessao();
    router.replace("/login");
  }

  if (mostrarPrimeiroAcesso) return <PrimeiroAcesso onConcluir={() => router.replace("/")} />;

  return (
    <Card className="w-full rounded-3xl shadow-sm sm:p-2">
      <CardHeader>
        <span className="mb-2 flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <KeyRound className="size-5" aria-hidden />
        </span>
        <CardTitle className="text-2xl font-semibold tracking-tight">{textos.titulo}</CardTitle>
        <CardDescription>
          {precisaTrocarSenha ? textos.avisoPrimeiroAcesso : textos.subtitulo}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="senha-atual">{textos.campoSenhaAtual}</Label>
            <PasswordInput
              id="senha-atual"
              autoComplete="current-password"
              required
              value={senhaAtual}
              onChange={(evento) => setSenhaAtual(evento.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="nova-senha">{textos.campoNovaSenha}</Label>
            <PasswordInput
              id="nova-senha"
              autoComplete="new-password"
              required
              value={novaSenha}
              onChange={(evento) => setNovaSenha(evento.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="confirmar-senha">{textos.campoConfirmarSenha}</Label>
            <PasswordInput
              id="confirmar-senha"
              autoComplete="new-password"
              required
              value={confirmarSenha}
              onChange={(evento) => setConfirmarSenha(evento.target.value)}
            />
          </div>
          {erro && (
            <p role="alert" className="text-sm text-cor-erro">
              {erro}
            </p>
          )}
          <Button type="submit" disabled={enviando || saindo} className="w-full">
            {enviando ? textos.salvando : textos.botaoSalvar}
          </Button>
        </form>
        {precisaTrocarSenha && (
          <Button type="button" variant="ghost" disabled={enviando || saindo} onClick={() => void sair()} className="mt-2 w-full">
            {rodape.sair}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
