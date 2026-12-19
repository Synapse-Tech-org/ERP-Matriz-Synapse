"use client";

import { useRef } from "react";
import { ArrowUpRight, CirclePlay } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { VideoTutorial, type VideoDoTutorial } from "./video-tutorial";

/** Cartão de apoio da Ajuda: abre o mesmo vídeo do primeiro acesso para quem pulou o onboarding. */
export function CartaoDoTutorial({ video, className }: { video: VideoDoTutorial; className: string }) {
  const player = useRef<HTMLVideoElement>(null);

  return (
    <article className={className}>
      <CirclePlay aria-hidden />
      <ArrowUpRight aria-hidden />
      <h3>{video.cartaoTitulo}</h3>
      <p>{video.descricao}</p>
      <Dialog onOpenChange={(aberto) => { if (!aberto) player.current?.pause(); }}>
        <DialogTrigger>{video.cartaoAcao}</DialogTrigger>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{video.cartaoTitulo}</DialogTitle>
            <DialogDescription>{video.duracao}</DialogDescription>
          </DialogHeader>
          <VideoTutorial video={video} ref={player} />
        </DialogContent>
      </Dialog>
    </article>
  );
}
