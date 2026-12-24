CREATE INDEX IF NOT EXISTS n8n_chat_histories_sessao_id_idx
    ON public.n8n_chat_histories (session_id, id DESC);
