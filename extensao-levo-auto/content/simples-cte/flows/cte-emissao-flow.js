export async function executarFluxoEmissaoCte(passos) {
    if (await passos.deveEmitir()) {
        if (!await passos.emitir()) return { ok: false, etapa: "emitir" };
        return { ok: true, emitido: true };
    }

    if (!await passos.salvar()) return { ok: false, etapa: "salvar" };
    return { ok: true, emitido: false };
}
