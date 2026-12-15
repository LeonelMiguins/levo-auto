export async function executarFluxoEmissaoCte(passos) {
    // Persistir os dados do CTe (incluindo placa e KM em Informações
    // adicionais) antes de abrir a etapa opcional de emissão.
    if (!await passos.salvar()) return { ok: false, etapa: "salvar" };

    if (await passos.deveEmitir()) {
        if (!await passos.emitir()) return { ok: false, etapa: "emitir" };
        return { ok: true, emitido: true };
    }

    return { ok: true, emitido: false };
}
