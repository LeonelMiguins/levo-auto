const TIPO_LOG_PROCESSO = "LEVO_AUTO_LOG_PROCESSO";

export function instalarCapturaLogsProcesso() {
    if (globalThis.__levoAutoCapturaLogsInstalada) return;
    globalThis.__levoAutoCapturaLogsInstalada = true;

    for (const nivel of ["info", "warn", "error"]) {
        const original = console[nivel].bind(console);
        console[nivel] = (...argumentos) => {
            original(...argumentos);
            const mensagem = argumentos.map(formatarArgumentoLog).filter(Boolean).join(" ");
            if (!mensagem || !globalThis.chrome?.runtime?.id) return;

            chrome.runtime.sendMessage({
                tipo: TIPO_LOG_PROCESSO,
                nivel,
                mensagem
            }).catch(() => {});
        };
    }
}

function formatarArgumentoLog(valor) {
    if (typeof valor === "string") return valor;
    if (valor instanceof Error) return valor.stack || valor.message;

    try {
        return JSON.stringify(valor);
    } catch {
        return String(valor);
    }
}
