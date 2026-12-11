export async function executarFluxoCiot(passos) {
    await passos.registrarEstado("abrindo_escolha");

    const modalEscolha = await passos.aguardarEscolha();
    if (!modalEscolha) return passos.falhar("Modal de escolha do CIOT nao abriu");

    const opcaoNovoCiot = passos.encontrarOpcaoNovo(modalEscolha);
    if (!opcaoNovoCiot) return passos.falhar("Opcao Emitir novo CIOT nao encontrada");

    await passos.registrarEstado("abrindo_novo");
    passos.abrirNovo(opcaoNovoCiot);

    const modalNovoCiot = await passos.aguardarNovo();
    if (!modalNovoCiot) return passos.falhar("Modal Novo CIOT nao abriu");

    await passos.registrarEstado("conferindo_dados");
    if (!await passos.conferirDados(modalNovoCiot)) return false;
    if (!await passos.marcarRetornoVazio(modalNovoCiot)) {
        return passos.falhar("Checkbox Retorno vazio nao ficou marcado");
    }

    if (!await passos.marcarAltoDesempenho(modalNovoCiot)) {
        return passos.falhar("Checkbox Operacao de alto desempenho nao ficou marcado");
    }

    await passos.registrarEstado("avancando_percurso");
    if (!await passos.avancarParaPercurso(modalNovoCiot)) {
        return passos.falhar("Botao Proximo dos dados da operacao nao encontrado");
    }

    const modalPercurso = await passos.aguardarPercurso();
    if (!modalPercurso) return passos.falhar("Tela Percurso do CIOT nao abriu");

    await passos.registrarEstado("preenchendo_percurso");
    if (!await passos.preencherDistanciaPercurso(modalPercurso)) {
        return passos.falhar("Distancia percorrida do CIOT nao foi preenchida");
    }

    if (!await passos.avancarAposPercurso(modalPercurso)) {
        return passos.falhar("Botao Proximo do percurso do CIOT nao encontrado");
    }

    await passos.registrarEstado("percurso_confirmado");
    if (!await passos.validarValorTotal()) return false;

    await passos.registrarEstado("emitindo");
    if (!await passos.emitirCiot()) {
        return passos.falhar("Botao Salvar e emitir CIOT nao encontrado ou indisponivel");
    }

    await passos.registrarEstado("emitido");
    return true;
}
