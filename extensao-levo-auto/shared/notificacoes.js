const TIPO_NOTIFICACAO_NATIVA = "LEVO_AUTO_NOTIFICACAO_NATIVA";

/**
 * Solicita uma notificacao nativa do navegador/Windows pelo service worker.
 * Pode ser importada pelo app ou pelos content scripts da extensao.
 */
export async function mostrarNotificacaoNativa({
    titulo = "LEVO AUTO",
    mensagem,
    id,
    prioridade = 0,
    requerInteracao = false
} = {}) {
    if (!String(mensagem || "").trim()) {
        return { ok: false, erro: "Informe a mensagem da notificacao." };
    }

    try {
        const resultado = await chrome.runtime.sendMessage({
            tipo: TIPO_NOTIFICACAO_NATIVA,
            titulo,
            mensagem,
            id,
            prioridade,
            requerInteracao
        });

        if (!resultado?.ok) {
            console.warn("A notificacao nativa nao foi criada.", resultado?.erro || "Resposta invalida do service worker.");
        }

        return resultado;
    } catch (erro) {
        console.warn("Nao foi possivel solicitar a notificacao nativa.", erro);
        return { ok: false, erro: erro?.message || String(erro) };
    }
}
