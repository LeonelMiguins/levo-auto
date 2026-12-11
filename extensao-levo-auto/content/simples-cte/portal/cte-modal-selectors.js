import { normalizar } from "../../../shared/text.js";

const SELETORES_MODAL = [
    "[role='dialog']",
    "[aria-modal='true']",
    ".MuiDialog-root",
    ".MuiDialog-paper",
    "form"
].join(",");

export function modalConfiraDadosCteEstaAtivo(modal) {
    return Boolean(
        modal &&
        estaVisivel(modal) &&
        normalizar(modal.innerText || modal.textContent || "").includes("CONFIRA OS DADOS DO CTE")
    );
}

export function encontrarModalConferenciaCteAtivo(documento = document) {
    return Array.from(documento.querySelectorAll(SELETORES_MODAL))
        .filter(estaVisivel)
        .filter(modalConfiraDadosCteEstaAtivo)
        .sort((a, b) => textoLimpo(a.textContent).length - textoLimpo(b.textContent).length)[0] || null;
}

export function encontrarCampoDestinatario(escopo = document) {
    const rotulos = Array.from(escopo.querySelectorAll(
        "label, .MuiFormLabel-root, .MuiTypography-root, span"
    ))
        .filter(estaVisivel)
        .filter((elemento) => {
            const texto = normalizar(elemento.textContent || "");
            return texto.includes("PARA QUEM VAI SER ENVIADA A MERCADORIA") ||
                texto.includes("DESTINATARIO");
        })
        .sort((a, b) => textoLimpo(a.textContent).length - textoLimpo(b.textContent).length);
    const rotulo = rotulos[0];

    if (!rotulo) return null;

    const idCampo = rotulo.getAttribute("for");
    const campoPorId = idCampo ? escopo.querySelector(`#${CSS.escape(idCampo)}`) : null;
    if (campoPorId && estaVisivel(campoPorId)) return campoPorId;

    let bloco = rotulo;
    for (let nivel = 0; nivel < 5 && bloco; nivel += 1, bloco = bloco.parentElement) {
        const campo = bloco.querySelector?.(
            "input:not([type='hidden']), [role='combobox'], [aria-haspopup='listbox'], .MuiSelect-select"
        );
        if (campo && estaVisivel(campo)) return campo;
    }

    return null;
}

function estaVisivel(elemento) {
    if (!elemento?.isConnected) return false;
    const estilo = getComputedStyle(elemento);
    const retangulo = elemento.getBoundingClientRect();
    return estilo.display !== "none" && estilo.visibility !== "hidden" &&
        retangulo.width > 0 && retangulo.height > 0;
}

function textoLimpo(texto) {
    return String(texto || "").replace(/\s+/g, " ").trim();
}
