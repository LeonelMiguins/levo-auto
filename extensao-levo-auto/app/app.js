import { formatarHora, formatarKm, formatarMoeda, formatarNumero, valorExiste } from "../shared/formatters.js";
import { STORAGE_KEYS } from "../shared/constants.js";
import { mostrarNotificacaoNativa } from "../shared/notificacoes.js";
import { instalarCapturaLogsProcesso } from "../shared/captura-logs.js";
import { normalizar } from "../shared/text.js";
import { carregarJson, carregarUsuarios, normalizarUsuarios } from "./services/data-service.js";
import { abrirOuReutilizarAbaSimplesCte } from "./services/cte-launcher.js";
import { buscarProdutorKm as buscarProdutorKmNaBase } from "./services/produtores-service.js";
import { validarRegrasCteSimplificado } from "./services/cte-simplificado-validation.js";
import { abrirOuReutilizarAbaRepom } from "./services/repom-launcher.js";
import { criarSessao, limparSessao, obterSessaoValida, salvarSessao } from "./services/session-service.js";
import { montarServico, montarServicoManual } from "./services/servico-service.js";
import {
    limparEtapasAutomacao,
    limparServicoTemporario,
    obterHistoricoPedagiosUsuario,
    obterPedagioEmitido,
    obterServicoAtual,
    salvarServicoAtual,
    salvarServicoRepomPendente,
    salvarSimplesCtePendente
} from "./services/storage-service.js";
import { extrairNfe } from "./services/xml-service.js";

const estado = {
    nfs: [],
    caminhoes: {},
    produtoresKm: [],
    usuarios: [],
    sessao: null,
    grupoCteSelecionadoId: ""
};

const $ = (seletor) => document.querySelector(seletor);

const campos = {
    placa: $("#placa"),
    placaAviso: $("#placaAviso"),
    cidade: $("#cidade"),
    nota: $("#nota"),
    quantidade: $("#quantidade"),
    autoConfirmar: $("#autoConfirmar"),
    autoConfirmarCte: $("#autoConfirmarCte"),
    autoIniciarCte: $("#autoIniciarCte"),
    autoImprimirCte: $("#autoImprimirCte"),
    modoCteSimplificado: $("#modoCteSimplificado"),
    semPedagio: $("#semPedagio")
};

const login = {
    form: $("#loginForm"),
    nome: $("#loginNome"),
    senha: $("#loginSenha"),
    status: $("#loginStatus"),
    usuarioSessao: $("#usuarioSessao")
};

const resumo = {
    produtor: $("#produtor"),
    emitente: $("#emitente"),
    municipio: $("#municipio"),
    kmPagamento: $("#kmPagamento"),
    notas: $("#notas"),
    peso: $("#peso"),
    valor: $("#valor")
};

const repomEmitido = {
    card: $("#pedagioCard"),
    numeroPedagio: $("#repomNumeroPedagio"),
    meioPagamento: $("#repomMeioPagamento"),
    valor: $("#repomValor"),
    empresa: $("#repomEmpresa"),
    historico: $("#historicoPedagios")
};

const processo = {
    logs: $("#processLogs")
};

instalarCapturaLogsProcesso();
iniciar();

async function iniciar() {
    const [caminhoes, produtoresKm, usuarios] = await Promise.all([
        carregarJson("data/caminhoes.json"),
        carregarJson("data/produtores-km.json"),
        carregarUsuarios()
    ]);

    estado.caminhoes = caminhoes;
    estado.produtoresKm = produtoresKm.produtores || [];
    estado.usuarios = normalizarUsuarios(usuarios);

    login.form.addEventListener("submit", entrar);
    $("#btnSair").addEventListener("click", sair);
    $("#xmlInput").addEventListener("change", importarXmls);
    campos.placa.addEventListener("input", validarPlacaNaTela);
    campos.cidade.addEventListener("input", atualizarBotaoIniciar);
    campos.nota.addEventListener("input", atualizarBotaoIniciar);
    campos.quantidade.addEventListener("input", atualizarBotaoIniciar);
    campos.autoConfirmarCte.addEventListener("change", salvarOpcoesAutomacao);
    campos.autoIniciarCte.addEventListener("change", salvarOpcoesAutomacao);
    campos.autoImprimirCte.addEventListener("change", salvarOpcoesAutomacao);
    campos.modoCteSimplificado.addEventListener("change", alterarModoCteSimplificado);
    campos.semPedagio.addEventListener("change", alternarSemPedagio);
    $("#btnIniciar").addEventListener("click", iniciarProcesso);
    $("#btnLimpar").addEventListener("click", limparTudo);
    chrome.storage.onChanged.addListener(atualizarQuandoStorageMudar);

    const sessao = await obterSessaoValida(estado.usuarios);

    if (sessao) {
        aplicarSessao(sessao);
        await restaurarServicoTemporario();
        aplicarPedagioEmitido(await obterPedagioEmitido());
        await aplicarHistoricoUsuario();
        await atualizarLogsProcesso();
    } else {
        bloquearAplicacao();
    }
}

async function entrar(event) {
    event.preventDefault();

    const nome = login.nome.value.trim();
    const senha = login.senha.value;

    if (!estado.usuarios.length) {
        setLoginStatus("Nenhum usuario cadastrado em data/users.json.", true);
        return;
    }

    const usuario = estado.usuarios.find((item) =>
        normalizar(item.nome) === normalizar(nome) &&
        String(item.senha || "") === senha
    );

    if (!usuario) {
        setLoginStatus("Usuario ou senha invalidos.", true);
        return;
    }

    const sessao = criarSessao(usuario);

    await salvarSessao(sessao);
    aplicarSessao(sessao);
    await restaurarServicoTemporario();
    await aplicarHistoricoUsuario();
}

function aplicarSessao(sessao) {
    estado.sessao = sessao;
    document.body.classList.remove("bloqueado");
    login.senha.value = "";
    login.usuarioSessao.textContent =
        `${sessao.nome} - sessao ate ${formatarHora(sessao.expiraEm)}`;
    aplicarPermissoesAdministrador();
}

function bloquearAplicacao() {
    estado.sessao = null;
    aplicarPermissoesAdministrador();
    document.body.classList.add("bloqueado");
    login.usuarioSessao.textContent = "";
    setLoginStatus("Entre para iniciar a automacao.", false);
    aplicarHistorico([]);
    renderizarLogsProcesso();
}

async function sair() {
    await limparSessao();
    bloquearAplicacao();
}

async function exigirSessao() {
    const sessao = await obterSessaoValida(estado.usuarios);

    if (sessao) {
        aplicarSessao(sessao);
        return sessao;
    }

    bloquearAplicacao();
    setLoginStatus("Sessao expirada. Entre novamente.", true);
    throw new Error("Sessao expirada");
}

async function restaurarServicoTemporario() {
    const servico = await obterServicoAtual();

    if (!servico) return;

    aplicarServicoNaTela(servico);
    aplicarPedagioEmitido(servico.pedagioEmitido || await obterPedagioEmitido());
    setStatus("Servico temporario carregado.", "ok");
}

async function importarXmls(event) {
    await exigirSessao();

    const arquivos = Array.from(event.target.files || []);

    if (!arquivos.length) return;

    try {
        const nfs = [];

        for (const arquivo of arquivos) {
            const xml = await arquivo.text();
            nfs.push(extrairNfe(xml, arquivo.name));
        }

        validarPlacasDasNotas(nfs);

        estado.nfs = nfs.sort((a, b) => Number(a.numero || 0) - Number(b.numero || 0));
        const servico = montarServico(estado.nfs, criarContextoServico());

        await limparEtapasAutomacao();
        await chrome.storage.local.remove(STORAGE_KEYS.logsProcesso);
        aplicarPedagioEmitido(null);
        aplicarServicoNaTela(servico);
        await salvarServicoAtual(servico);

        if (servico.gruposProdutores.length > 1 && !servico.modoCteSimplificado) {
            registrarBloqueiosCteSimplificado(validarRegrasCteSimplificado(estado.nfs));
        }

        try {
            await atualizarLogsProcesso();
        } catch (error) {
            // Os dados ja foram salvos; uma falha ao redesenhar os logs nao
            // deve apresentar a importacao concluida como se tivesse falhado.
            console.warn("XMLs importados, mas nao foi possivel atualizar os logs do processo.", error);
        }

        const variosDestinos = (servico.destinoPedagio?.destinos || []).length > 1;
        const mensagemKm = valorExiste(servico.kmPagamento)
            ? ` Pedagio para ${servico.cidade}${variosDestinos ? " (cidade mais longe)" : ""}: ${formatarKm(servico.kmPagamento)}.`
            : " Produtor nao encontrado na base de KM.";

        setStatus(`${nfs.length} XML(s) importado(s) e salvos temporariamente.${mensagemKm}`, "ok");
    } catch (error) {
        console.error(error);
        setStatus(error.message || "Nao foi possivel ler os XMLs.", "error");
    } finally {
        event.target.value = "";
    }
}

function aplicarServicoNaTela(servico) {
    $("#appView").classList.toggle("xml-carregado", Boolean(servico.nfs?.length));
    campos.placa.value = servico.codigo || servico.caminhao?.placa || "";
    campos.cidade.value = servico.cidade || "";
    campos.nota.value = servico.nota || "";
    campos.quantidade.value = servico.quantidade || 0;
    campos.autoConfirmar.checked = Boolean(servico.autoConfirmar ?? servico.autoImprimir);
    campos.autoConfirmarCte.checked = podeAutoconfirmarCte() && Boolean(servico.autoConfirmarCte);
    campos.autoIniciarCte.checked = podeUsarRecursosAdministrador() && Boolean(servico.autoIniciarCte);
    campos.autoImprimirCte.checked = Boolean(servico.autoImprimirCte);
    campos.modoCteSimplificado.checked = Boolean(
        servico.modoCteSimplificado ?? (servico.gruposProdutores?.length > 1)
    );
    campos.semPedagio.checked = Boolean(servico.semPedagio);
    atualizarOpcaoAutoconfirmarRepom();

    estado.grupoCteSelecionadoId = obterGrupoSelecionado(servico)?.id || servico.grupoCteSelecionadoId || "";
    renderizarProdutores(servico);
    resumo.emitente.textContent = servico.resumo?.emitente || "-";
    resumo.municipio.textContent = servico.resumo?.municipio || servico.cidade || "-";
    resumo.kmPagamento.textContent = formatarKm(
        servico.distanciaPagamento ??
        servico.distanciaKm ??
        servico.kmPagamento ??
        servico.resumo?.distanciaPagamento ??
        servico.resumo?.distanciaKm ??
        servico.resumo?.kmPagamento
    );
    resumo.notas.textContent = servico.resumo?.notas?.join(", ") || servico.nota || "-";
    resumo.peso.textContent = formatarNumero(servico.resumo?.pesoTotal, " kg");
    resumo.valor.textContent = formatarMoeda(servico.resumo?.valorTotal);

    validarPlacaNaTela();
}

async function fazerRepom() {
    const sessao = await exigirSessao();
    const servico = montarServicoManual(
        await obterServicoAtual() || {},
        obterValoresTela(),
        criarContextoServico()
    );

    if (!servico.cidade || !servico.nota || !servico.quantidade) {
        setStatus("Informe cidade, nota inicial e quantidade antes de fazer o Repom.", "error");
        return;
    }

    if (servico.semPedagio) {
        setStatus("Servico marcado como sem pedagio. O fluxo de CTE sera iniciado diretamente.", "error");
        return;
    }

    if (!validarPlacaNaTela()) {
        setStatus("Corrija a placa antes de fazer o Repom.", "error");
        return;
    }

    await salvarServicoRepomPendente(servico, sessao);
    aplicarPedagioEmitido(null);
    console.info(`Pedágio iniciado para ${servico.cidade}, nota ${servico.nota}.`);

    const aba = await abrirOuReutilizarAbaRepom();
    const acao = aba.reutilizada ? "reutilizada" : "aberta";

    void mostrarNotificacaoNativa({
        titulo: "Pedágio iniciado",
        mensagem: `Abrindo o Repom para ${servico.cidade}, nota ${servico.nota}.`
    });

    setStatus(`Servico enviado para o Repom. A aba do Repom foi ${acao}.`, "ok");
    await atualizarLogsProcesso();
}

async function iniciarProcesso() {
    if (campos.semPedagio.checked) {
        await fazerCte();
        return;
    }

    const pedagio = await obterPedagioEmitido();
    const pedagioOk = Boolean(
        pedagio?.numeroPedagio &&
        pedagio?.numeroMeioPagamento &&
        pedagio?.valor &&
        pedagio?.empresa
    );

    if (pedagioOk) {
        await fazerCte();
        return;
    }

    await fazerRepom();
}

async function fazerCte() {
    const sessao = await exigirSessao();

    const pedagio = await obterPedagioEmitido();
    const servicoBase = await obterServicoAtual();
    const servicoAtualizado = montarServicoManual(
        servicoBase || {},
        obterValoresTela(),
        criarContextoServico()
    );
    const servico = prepararServicoParaCte(servicoAtualizado);
    if (servico?.modoCteSimplificado) {
        const validacaoSimplificado = validarRegrasCteSimplificado(servico.nfs || estado.nfs);
        if (!validacaoSimplificado.valido) {
            registrarBloqueiosCteSimplificado(validacaoSimplificado);
            campos.modoCteSimplificado.checked = false;
            await salvarServicoAtual({ ...servico, modoCteSimplificado: false });
            setStatus("CTe simplificado bloqueado: os XMLs não atendem às regras do portal.", "error");
            await atualizarLogsProcesso();
            return;
        }
    }
    const semPedagio = Boolean(servico?.semPedagio || campos.semPedagio.checked);

    if (!semPedagio && (!pedagio?.numeroPedagio || !pedagio?.numeroMeioPagamento || !pedagio?.valor || !pedagio?.empresa)) {
        aplicarPedagioEmitido(null);
        setStatus("Consuma o pedagio no Repom antes de fazer o CTE.", "error");
        return;
    }

    if (semPedagio && (!servico?.cidade || !servico?.nota || !servico?.quantidade)) {
        setStatus("Carregue ou salve os dados da nota antes de fazer o CTE.", "error");
        return;
    }

    if (!servico?.caminhao?.transportadora) {
        setStatus("Transportadora do caminhao nao encontrada na base.", "error");
        return;
    }

    await salvarServicoAtual(servico);
    await salvarSimplesCtePendente(servico, semPedagio ? null : pedagio, sessao);
    console.info(servico.modoCteSimplificado
        ? "Modo de emissao selecionado: CTe simplificado para notas de produtores diferentes."
        : "Modo de emissao selecionado: CTe normal para notas do mesmo produtor.");
    console.info(`CTe iniciado para ${servico.caminhao.transportadora}.`);

    const aba = await abrirOuReutilizarAbaSimplesCte();
    const acao = aba.reutilizada ? "reutilizada" : "aberta";

    void mostrarNotificacaoNativa({
        titulo: "CTe iniciado",
        mensagem: `Iniciando o Simples CTE para ${servico.caminhao.transportadora}.`
    });

    setStatus(`Simples CTE ${acao}. Buscando empresa: ${servico.caminhao.transportadora}.`, "ok");
    await atualizarLogsProcesso();
}

async function alterarModoCteSimplificado() {
    if (!campos.modoCteSimplificado.checked) {
        await salvarOpcoesAutomacao();
        return;
    }

    const servico = await obterServicoAtual();
    const nfs = estado.nfs.length ? estado.nfs : servico?.nfs || [];
    const validacao = validarRegrasCteSimplificado(nfs);
    if (!validacao.valido) {
        campos.modoCteSimplificado.checked = false;
        if (servico) {
            await salvarServicoAtual({ ...servico, modoCteSimplificado: false });
        }
        registrarBloqueiosCteSimplificado(validacao);
        setStatus("CTe simplificado indisponível: os XMLs não atendem às regras do portal.", "error");
        await atualizarLogsProcesso();
        return;
    }

    await salvarOpcoesAutomacao();
}

function registrarBloqueiosCteSimplificado(validacao) {
    for (const motivo of validacao.motivos || []) {
        console.warn(`CTe simplificado indisponível: ${motivo}`);
    }
}

async function limparTudo() {
    await exigirSessao();

    estado.nfs = [];
    estado.grupoCteSelecionadoId = "";
    await limparServicoTemporario();
    await chrome.storage.local.remove(STORAGE_KEYS.logsProcesso);

    Object.values(campos).forEach((campo) => {
        if (campo.type === "checkbox") {
            campo.checked = false;
        } else if ("value" in campo) {
            campo.value = "";
        }
    });
    atualizarOpcaoAutoconfirmarRepom();

    Object.values(resumo).filter((item) => item !== resumo.produtor).forEach((item) => {
        item.textContent = "-";
    });
    renderizarProdutores({ resumo: {} });
    $("#appView").classList.remove("xml-carregado");

    aplicarPedagioEmitido(null);
    await atualizarLogsProcesso();
    validarPlacaNaTela();
    atualizarBotaoIniciar();
    setStatus("Nenhum XML carregado.", "empty");
}

function obterValoresTela() {
    return {
        placa: campos.placa.value,
        cidade: campos.cidade.value,
        nota: campos.nota.value,
        quantidade: campos.quantidade.value,
        autoConfirmar: campos.autoConfirmar.checked,
        autoConfirmarCte: podeAutoconfirmarCte() && campos.autoConfirmarCte.checked,
        autoIniciarCte: podeUsarRecursosAdministrador() && campos.autoIniciarCte.checked,
        autoImprimirCte: campos.autoImprimirCte.checked,
        modoCteSimplificado: campos.modoCteSimplificado.checked,
        semPedagio: campos.semPedagio.checked
    };
}

function criarContextoServico() {
    return {
        autoConfirmar: campos.autoConfirmar.checked,
        autoConfirmarCte: podeAutoconfirmarCte() && campos.autoConfirmarCte.checked,
        autoIniciarCte: podeUsarRecursosAdministrador() && campos.autoIniciarCte.checked,
        autoImprimirCte: campos.autoImprimirCte.checked,
        modoCteSimplificado: campos.modoCteSimplificado.checked,
        semPedagio: campos.semPedagio.checked,
        buscarCaminhao,
        buscarProdutorKm
    };
}

function buscarCaminhao(valor) {
    const busca = normalizarPlacaOuCodigo(valor);

    if (!busca) return null;

    return estado.caminhoes[busca] ||
        estado.caminhoes[busca.slice(0, 3)] ||
        Object.entries(estado.caminhoes)
            .find(([codigo, caminhao]) =>
                normalizarPlacaOuCodigo(codigo) === busca ||
                normalizarPlacaOuCodigo(caminhao?.placa) === busca ||
                (busca.length >= 3 && normalizarPlacaOuCodigo(caminhao?.placa).startsWith(busca))
            )?.[1] ||
        null;
}

function normalizarPlacaOuCodigo(valor) {
    return String(valor || "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .trim();
}

function validarPlacasDasNotas(nfs) {
    const placas = Array.from(new Set(
        nfs
            .map((nf) => String(nf.placa || "").toUpperCase().replace(/[^A-Z0-9]/g, ""))
            .filter(Boolean)
    ));

    if (placas.length <= 1) return;

    const detalhes = nfs
        .map((nf) => {
            const placa = String(nf.placa || "").toUpperCase().trim() || "sem placa";
            const nota = nf.numero ? `NF ${nf.numero}` : nf.arquivo;

            return `${nota}: ${placa}`;
        })
        .join(" | ");

    throw new Error(`XMLs com placas diferentes. Selecione notas de apenas um caminhao. ${detalhes}`);
}

function validarPlacaNaTela() {
    const placa = campos.placa.value.trim();
    const encontrada = !placa || Boolean(buscarCaminhao(placa));
    campos.placaAviso.hidden = encontrada;
    campos.placa.classList.toggle("field-error", !encontrada);
    atualizarBotaoIniciar();
    return encontrada;
}

function atualizarBotaoIniciar() {
    $("#btnIniciar").disabled =
        !campos.cidade.value.trim() ||
        !campos.nota.value.trim() ||
        !Number(campos.quantidade.value || 0) ||
        !validarPlacaSemAtualizarTela();
}

function validarPlacaSemAtualizarTela() {
    const placa = campos.placa.value.trim();
    return !placa || Boolean(buscarCaminhao(placa));
}

function buscarProdutorKm(nf) {
    return buscarProdutorKmNaBase(estado.produtoresKm, nf);
}

function atualizarQuandoStorageMudar(changes, areaName) {
    if (areaName !== "local") return;

    if (changes[STORAGE_KEYS.repomPedagioEmitido]) {
        aplicarPedagioEmitido(changes[STORAGE_KEYS.repomPedagioEmitido].newValue || null);
    }

    if (
        changes[STORAGE_KEYS.logsProcesso] ||
        changes[STORAGE_KEYS.servicoAtual] ||
        changes[STORAGE_KEYS.repomPendente] ||
        changes[STORAGE_KEYS.simplesCtePendente]
    ) {
        atualizarLogsProcesso();
    }

    if (changes[STORAGE_KEYS.historicoPedagios]) {
        aplicarHistoricoUsuario();
    }
}

function aplicarPedagioEmitido(pedagio) {
    const temPedagio = Boolean(
        pedagio?.numeroPedagio &&
        pedagio?.numeroMeioPagamento &&
        pedagio?.valor &&
        pedagio?.empresa
    );
    repomEmitido.card.classList.toggle("has-pedagio", temPedagio);
    repomEmitido.card.classList.toggle("empty", !temPedagio);
    repomEmitido.numeroPedagio.textContent = pedagio?.numeroPedagio || "-";
    repomEmitido.meioPagamento.textContent = pedagio?.numeroMeioPagamento || "-";
    repomEmitido.valor.textContent = formatarValorRepom(pedagio?.valor);
    repomEmitido.empresa.textContent = pedagio?.empresa || "-";
    atualizarBotaoIniciar();
    atualizarLogsProcesso();
}

async function alternarSemPedagio() {
    atualizarOpcaoAutoconfirmarRepom();
    await salvarOpcoesAutomacao();
    aplicarPedagioEmitido(campos.semPedagio.checked ? null : await obterPedagioEmitido());
    await atualizarLogsProcesso();
    atualizarBotaoIniciar();
}

async function salvarOpcoesAutomacao() {
    atualizarOpcaoAutoconfirmarRepom();

    if (!podeAutoconfirmarCte()) {
        campos.autoConfirmarCte.checked = false;
    }

    if (!podeUsarRecursosAdministrador()) {
        campos.autoIniciarCte.checked = false;
    }

    const servicoAtual = await obterServicoAtual();

    if (servicoAtual) {
        await salvarServicoAtual({
            ...servicoAtual,
            semPedagio: campos.semPedagio.checked,
            autoConfirmar: campos.autoConfirmar.checked,
            autoConfirmarCte: podeAutoconfirmarCte() && campos.autoConfirmarCte.checked,
            autoIniciarCte: podeUsarRecursosAdministrador() && campos.autoIniciarCte.checked,
            autoImprimirCte: campos.autoImprimirCte.checked,
            modoCteSimplificado: campos.modoCteSimplificado.checked
        });
    }
}

function podeAutoconfirmarCte() {
    return podeUsarRecursosAdministrador();
}

function podeUsarRecursosAdministrador() {
    return estado.sessao?.is_admin === true;
}

function atualizarOpcaoAutoconfirmarRepom() {
    const desabilitada = campos.semPedagio.checked;
    if (desabilitada) campos.autoConfirmar.checked = false;
    campos.autoConfirmar.disabled = desabilitada;
    campos.autoConfirmar.closest("label")?.classList.toggle("disabled", desabilitada);
    campos.autoConfirmar.title = desabilitada
        ? "Indisponivel quando o servico esta marcado sem pedagio"
        : "";

    const autoIniciarIndisponivel = desabilitada || !podeUsarRecursosAdministrador();
    if (desabilitada) campos.autoIniciarCte.checked = false;
    campos.autoIniciarCte.disabled = autoIniciarIndisponivel;
    campos.autoIniciarCte.closest("label")?.classList.toggle("disabled", autoIniciarIndisponivel);
    campos.autoIniciarCte.title = desabilitada
        ? "Indisponivel quando o servico esta marcado sem pedagio"
        : autoIniciarIndisponivel
            ? "Disponivel somente para administradores"
            : "";
}

function aplicarPermissoesAdministrador() {
    aplicarPermissaoCheckboxAdministrador(
        campos.autoConfirmarCte,
        "Disponivel somente para administradores"
    );
    aplicarPermissaoCheckboxAdministrador(
        campos.autoIniciarCte,
        "Disponivel somente para administradores"
    );
    atualizarOpcaoAutoconfirmarRepom();
}

function aplicarPermissaoCheckboxAdministrador(campo, mensagem) {
    const permitido = podeUsarRecursosAdministrador();

    campo.disabled = !permitido;
    campo.closest("label")?.classList.toggle("disabled", !permitido);
    campo.title = permitido
        ? ""
        : mensagem;

    if (!permitido) {
        campo.checked = false;
    }
}

async function atualizarLogsProcesso() {
    if (!processo.logs) return;

    const storage = await chrome.storage.local.get(STORAGE_KEYS.logsProcesso);
    renderizarLogsProcesso(storage[STORAGE_KEYS.logsProcesso] || []);
}

function renderizarLogsProcesso(logs = []) {
    if (!processo.logs) return;
    if (!logs.length) {
        const vazio = document.createElement("li");
        vazio.className = "process-log-empty";
        vazio.textContent = "Nenhum aviso ou erro registrado.";
        processo.logs.replaceChildren(vazio);
        return;
    }

    processo.logs.replaceChildren(
        ...logs.map((item) => {
            const linha = document.createElement("li");
            linha.className = `process-log ${item.nivel}`;

            const horario = document.createElement("time");
            horario.className = "process-log-time";
            horario.dateTime = new Date(item.criadoEm).toISOString();
            horario.textContent = new Date(item.criadoEm).toLocaleTimeString("pt-BR", {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit"
            });

            const icone = document.createElement("span");
            icone.className = "process-log-icon";
            icone.setAttribute("aria-hidden", "true");
            icone.textContent = item.nivel === "error" ? "!" : "i";

            const mensagem = document.createElement("span");
            mensagem.className = "process-log-message";
            mensagem.textContent = item.mensagem;

            linha.append(horario, icone, mensagem);
            return linha;
        })
    );

}

async function aplicarHistoricoUsuario() {
    if (!estado.sessao?.nome) {
        aplicarHistorico([]);
        return;
    }

    aplicarHistorico(await obterHistoricoPedagiosUsuario(estado.sessao.nome));
}

function aplicarHistorico(historico) {
    if (!repomEmitido.historico) return;

    const itens = historico.slice(0, 8);

    if (!itens.length) {
        repomEmitido.historico.textContent = "Nenhum pedagio emitido.";
        return;
    }

    repomEmitido.historico.replaceChildren(
        ...itens.map((item) => {
            const elemento = document.createElement("article");
            const titulo = document.createElement("strong");
            const detalhes = document.createElement("span");
            const produtor = document.createElement("span");

            elemento.className = "history-item";
            titulo.textContent = `Pedagio ${item.repom?.numeroPedagio || "-"}`;
            detalhes.textContent = [
                item.repom?.empresa,
                formatarValorRepom(item.repom?.valor),
                item.repom?.numeroMeioPagamento
            ].filter(Boolean).join(" | ");
            produtor.textContent = [
                item.servico?.produtor,
                item.servico?.municipio
            ].filter(Boolean).join(" - ");

            elemento.append(titulo, detalhes, produtor);
            return elemento;
        })
    );
}

function renderizarProdutores(servico) {
    const grupos = Array.isArray(servico.gruposProdutores) ? servico.gruposProdutores : [];

    if (!grupos.length) {
        const linha = document.createElement("tr");
        linha.className = "producer-empty-row";
        const celula = document.createElement("td");
        celula.colSpan = 7;
        celula.textContent = servico.resumo?.produtor || "Carregue os XMLs para ver os produtores.";
        linha.append(celula);
        resumo.produtor.replaceChildren(linha);
        return;
    }

    const selecionado = obterGrupoSelecionado(servico) || grupos[0];

    resumo.produtor.replaceChildren(
        ...grupos.map((grupo, indice) => {
            const linha = document.createElement("tr");
            const selecionadoAtual = grupo.id === selecionado.id;
            linha.className = selecionadoAtual ? "producer-row selected" : "producer-row";

            const celulaIndice = document.createElement("td");
            celulaIndice.textContent = String(indice + 1);
            linha.append(celulaIndice);

            const celulaProdutor = document.createElement("td");
            const botao = document.createElement("button");
            botao.type = "button";
            botao.className = "producer-select";
            botao.dataset.grupoProdutorId = grupo.id;
            botao.setAttribute("aria-pressed", String(selecionadoAtual));
            botao.textContent = grupo.produtor || "-";
            botao.addEventListener("click", () => selecionarGrupoProdutorCte(grupo.id));
            celulaProdutor.append(botao);
            linha.append(celulaProdutor);

            const valores = [
                grupo.notas?.join(", ") || "-",
                grupo.emitente || servico.resumo?.emitente || "-",
                grupo.municipio || grupo.cidade || "-",
                valorExiste(grupo.distanciaPagamento) ? formatarKm(grupo.distanciaPagamento) : "-",
                valorExiste(grupo.pesoTotal) ? formatarNumero(grupo.pesoTotal, "") : "-"
            ];
            valores.forEach((valor) => {
                const celula = document.createElement("td");
                celula.textContent = valor;
                linha.append(celula);
            });

            return linha;
        })
    );
}

async function selecionarGrupoProdutorCte(grupoId) {
    const servico = await obterServicoAtual();

    if (!servico) return;

    const atualizado = {
        ...servico,
        grupoCteSelecionadoId: grupoId
    };

    estado.grupoCteSelecionadoId = grupoId;
    await salvarServicoAtual(atualizado);
    aplicarServicoNaTela(atualizado);
    setStatus("Grupo de produtor selecionado para o CTE.", "ok");
}

function prepararServicoParaCte(servico) {
    if (!servico) return null;

    const caminhao = servico.caminhao?.transportadora ?
        servico.caminhao :
        buscarCaminhao(servico.codigo || servico.placa || servico.caminhao?.placa || campos.placa.value);
    const grupos = Array.isArray(servico.gruposProdutores) ? servico.gruposProdutores : [];
    const grupo = obterGrupoSelecionado(servico);
    const modoCteSimplificado = Boolean(servico.modoCteSimplificado ?? (grupos.length > 1));
    const servicoComCaminhao = {
        ...servico,
        codigo: caminhao?.placa || servico.codigo,
        caminhao,
        modoCteSimplificado
    };

    if (!grupo || !grupos.length) return servicoComCaminhao;

    if (modoCteSimplificado) {
        const destino = servico.destinoPedagio || {};
        const grupoSimplificado = {
            id: "cte-simplificado",
            produtor: grupos.map((item) => item.produtor).filter(Boolean).join(" / "),
            emitente: servico.resumo?.emitente || "",
            cidade: destino.municipio || servico.cidade || "",
            municipio: `${destino.municipio || servico.cidade || ""}${destino.uf ? `/${destino.uf}` : ""}`,
            uf: destino.uf || "",
            notas: grupos.flatMap((item) => item.notas || []),
            chavesAcesso: grupos.flatMap((item) => item.chavesAcesso || []),
            arquivosXml: grupos.flatMap((item) => item.arquivosXml || []),
            pesoTotal: grupos.reduce((total, item) => total + Number(item.pesoTotal || 0), 0),
            valorTotal: grupos.reduce((total, item) => total + Number(item.valorTotal || 0), 0),
            distanciaPagamento: destino.distancia ?? grupos.reduce((maior, item) =>
                Number(item.distanciaPagamento || 0) > Number(maior || 0) ? item.distanciaPagamento : maior, 0)
        };

        return {
            ...servicoComCaminhao,
            distanciaPagamento: grupoSimplificado.distanciaPagamento,
            kmPagamento: grupoSimplificado.distanciaPagamento,
            gruposCte: grupos.map(semNfsInternasGrupo),
            grupoCte: semNfsInternasGrupo(grupoSimplificado),
            indiceGrupoCteAtual: 0,
            resumo: {
                ...servico.resumo,
                produtor: grupoSimplificado.produtor,
                municipio: grupoSimplificado.municipio,
                notas: grupoSimplificado.notas,
                pesoTotal: grupoSimplificado.pesoTotal,
                valorTotal: grupoSimplificado.valorTotal,
                distanciaPagamento: grupoSimplificado.distanciaPagamento,
                kmPagamento: grupoSimplificado.distanciaPagamento
            }
        };
    }

    return {
        ...servicoComCaminhao,
        grupoCteSelecionadoId: grupo.id,
        gruposCte: grupos.map(semNfsInternasGrupo),
        grupoCte: semNfsInternasGrupo(grupo),
        indiceGrupoCteAtual: 0,
        resumo: {
            ...servico.resumo,
            produtor: grupo.produtor,
            emitente: grupo.emitente || servico.resumo?.emitente,
            municipio: grupo.municipio || grupo.cidade || servico.resumo?.municipio,
            notas: grupo.notas || [],
            pesoTotal: grupo.pesoTotal || 0,
            valorTotal: grupo.valorTotal || 0
        }
    };
}

function obterGrupoSelecionado(servico) {
    const grupos = Array.isArray(servico?.gruposProdutores) ? servico.gruposProdutores : [];

    if (!grupos.length) return null;

    const grupoId = estado.grupoCteSelecionadoId || servico.grupoCteSelecionadoId;
    return grupos.find((grupo) => grupo.id === grupoId) || grupos[0];
}

function semNfsInternasGrupo(grupo) {
    const { nfs, ...restante } = grupo;
    return restante;
}

function formatarValorRepom(valor) {
    if (!valorExiste(valor)) return "-";

    const texto = String(valor).trim();
    const numero = Number(
        texto.includes(",")
            ? texto.replace(/\./g, "").replace(",", ".")
            : texto
    );

    return Number.isFinite(numero) ? formatarMoeda(numero) : texto;
}

function setLoginStatus(mensagem, erro) {
    login.status.textContent = mensagem;
    login.status.className = `login-status${erro ? " error" : ""}`;
}

function setStatus(mensagem, tipo) {
    const status = $("#status");
    status.textContent = mensagem;
    status.className = `status ${tipo === "error" ? "error" : tipo === "empty" ? "empty" : ""}`;
}
