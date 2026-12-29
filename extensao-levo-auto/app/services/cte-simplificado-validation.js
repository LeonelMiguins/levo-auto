import { normalizar } from "../../shared/text.js";

export function validarRegrasCteSimplificado(nfs = []) {
    const notas = Array.isArray(nfs) ? nfs : [];
    const motivos = [];

    if (notas.length < 2) {
        motivos.push("O CTe simplificado exige no mínimo 2 documentos (XMLs).");
    }

    const ufs = new Set(notas.map((nf) => normalizar(nf?.uf)).filter(Boolean));
    if (notas.some((nf) => !normalizar(nf?.uf))) {
        motivos.push("Não foi possível confirmar a UF de todas as notas para validar que o transporte ocorre no mesmo estado.");
    } else if (ufs.size > 1 || [...ufs].some((uf) => uf !== "PR")) {
        motivos.push(`A origem do CTe simplificado é Cascavel/PR, então todos os destinatários precisam estar no mesmo estado da origem. UFs encontradas: ${[...ufs].join(", ")}.`);
    }

    const emitentes = new Set(notas.map((nf) => chavePessoa(nf?.emitenteCnpj, nf?.emitente)).filter(Boolean));
    if (notas.some((nf) => !chavePessoa(nf?.emitenteCnpj, nf?.emitente))) {
        motivos.push("Não foi possível confirmar o emitente de todas as notas.");
    } else if (emitentes.size !== 1) {
        motivos.push("O CTe simplificado exige notas de um único emitente.");
    }

    const destinatarios = new Set(notas.map((nf) => chavePessoa(nf?.produtorDocumento, nf?.produtor)).filter(Boolean));
    if (notas.some((nf) => !chavePessoa(nf?.produtorDocumento, nf?.produtor))) {
        motivos.push("Não foi possível confirmar o destinatário de todas as notas.");
    }
    if (destinatarios.size < 2) {
        motivos.push("O CTe simplificado exige pelo menos 2 destinatários diferentes.");
    }

    return { valido: motivos.length === 0, motivos };
}

function chavePessoa(documento, nome) {
    const numero = String(documento || "").replace(/\D/g, "");
    if (numero) return `doc:${numero}`;
    const nomeNormalizado = normalizar(nome);
    return nomeNormalizado ? `nome:${nomeNormalizado}` : "";
}
