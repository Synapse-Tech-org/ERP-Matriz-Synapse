"use client";

import { useState, type Ref } from "react";

import type { Textos } from "@/lib/config/schema";

export type VideoDoTutorial = NonNullable<Textos["trocarSenha"]["primeiroAcesso"]>["video"];

/** Player sem autoplay: só os metadados e a capa são baixados antes de a pessoa apertar o play. */
export function VideoTutorial({ video, ref }: { video: VideoDoTutorial; ref?: Ref<HTMLVideoElement> }) {
  const [falhou, setFalhou] = useState(false);

  if (falhou) return <p role="status" className="text-sm text-muted-foreground">{video.erro}</p>;

  return (
    <figure className="space-y-2">
      <video
        ref={ref}
        src={video.url}
        poster={video.capa || undefined}
        aria-label={video.rotulo}
        controls
        playsInline
        preload="metadata"
        onError={() => setFalhou(true)}
        className="aspect-video w-full rounded-xl border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <figcaption className="text-xs text-muted-foreground">{video.descricao}</figcaption>
    </figure>
  );
}
