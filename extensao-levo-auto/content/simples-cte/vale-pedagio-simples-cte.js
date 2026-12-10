import { STORAGE_KEYS } from "../../shared/constants.js";
import { normalizar } from "../../shared/text.js";
import { mostrarNotificacaoNativa } from "../../shared/notificacoes.js";
import { executarFluxoValePedagio } from "./flows/vale-pedagio-flow.js";
import { executarFluxoCiot } from "./flows/ciot-flow.js";

const INTERVALO_BUSCA_MS = 200;
const TIMEOUT_AUTOCOMPLETE_MS = 8000;
const TIMEOUT_ATUALIZACAO_VIAGEM_MS = 15000;
const FORNECEDOR_VALE_PEDAGIO = "REPOM S.A.";
const RESPONSAVEIS_VALE_PEDAGIO = {
    PLUSVAL: "PLUSVAL AGROAVICOLA LTDA 04 - Cascavel/PR - 35.030.372/0005-79",
    PLUMA: "PLUMA AGRO AVICOLA LTDA 49 - Cascavel/PR - 04.656.883/0028-63"
};

const modaisPreparados = new WeakSet();
const modaisValidando = new WeakSet();

export function escutarValePedagioSimplesCte() {
    if (window.__levoAutoValePedagioListener) return;

    window.__levoAutoValePedagioListener = true;

    observarModalValePedagio();

    const observer = new MutationObserver(observarModalValePedagio);
    observer.observe(document.documentElement, {
        childList: true,
        subtree: true
    });

    window.__levoAutoValePedagioInterval = setInterval(observarModalValePedagio, 1000);
}

async function observarModalValePedagio() {
    const modal = encontrarModalDadosViagem();

    document.getElementById("levo-auto-vale-pedagio-flutuante")?.remove();

    if (!modal || modaisPreparados.has(modal) || modaisValidando.has(modal)) return;
    if (modal.querySelector("[data-levo-auto-vale-pedagio]")) {
        modaisPreparados.add(modal);
        return;
    }

    modaisValidando.add(modal);

    try {
        await sleep(250);

        if (inserirBotaoAutoPreencher(modal)) {
            modaisPreparados.add(modal);
            console.log("Botao INICIAR MDFE/CIOT inserido no modal Informe os dados da viagem.");
        }
    } finally {
        modaisValidando.delete(modal);
    }
}

async function validarDadosViagemAntesDoBotao(modal) {
    const placaOk = await garantirPlacaDaViagem(modal);
    if (!placaOk) {
        console.warn("INICIAR MDFE/CIOT interrompido: placa da viagem nao confirmada.");
        return false;
    }

    const checkboxOk = await garantirOperacaoAltoDesempenhoMarcada(modal);

    if (!checkboxOk || !placaOk) {
        console.warn("INICIAR MDFE/CIOT aguardando dados validos da viagem.", {
            operacaoAltoDesempenhoOk: checkboxOk,
            placaViagemOk: placaOk
        });
        return false;
    }

    return true;
}

async function garantirOperacaoAltoDesempenhoMarcada(modal) {
    const inicio = Date.now();
    let controle = null;

    while (!controle && Date.now() - inicio < TIMEOUT_ATUALIZACAO_VIAGEM_MS) {
        controle = encontrarControleOperacaoAltoDesempenho(modal);

        if (!controle) await sleep(INTERVALO_BUSCA_MS);
    }

    if (!controle) return false;
    const { checkbox, rotulo } = controle;

    if (!checkbox.checked) {
        const alvoClique = checkbox.closest(".MuiCheckbox-root, .MuiButtonBase-root") || rotulo || checkbox;
        alvoClique.click();
        await aguardarCheckboxMarcado(checkbox, 1500);

        if (!checkbox.checked) {
            checkbox.click();
            await aguardarCheckboxMarcado(checkbox, 1500);
        }
    }

    return checkbox.checked;
}

function encontrarControleOperacaoAltoDesempenho(modal) {
    const checkboxSeletor = "input[type='checkbox']";
    const textos = Array.from(modal.querySelectorAll("label, span, p, div"))
        .filter(isVisivel)
        .filter((elemento) => normalizarBusca(elemento.textContent).includes("OPERACAO DE ALTO DESEMPENHO"))
        .sort((a, b) => textoLimpo(a.textContent).length - textoLimpo(b.textContent).length);

    for (const rotulo of textos) {
        const dentroDoRotulo = rotulo.querySelector(checkboxSeletor);
        if (dentroDoRotulo) return { checkbox: dentroDoRotulo, rotulo };

        let ancestral = rotulo.parentElement;
        while (ancestral && ancestral !== modal) {
            const caixas = ancestral.querySelectorAll(checkboxSeletor);
            if (caixas.length === 1) return { checkbox: caixas[0], rotulo };
            if (caixas.length > 1) break;
            ancestral = ancestral.parentElement;
        }
    }

    const caixas = Array.from(modal.querySelectorAll(checkboxSeletor));
    return caixas.length === 1 ? { checkbox: caixas[0], rotulo: null } : null;
}

async function garantirPlacaDaViagem(modal) {
    const storage = await chrome.storage.local.get([
        STORAGE_KEYS.servicoAtual,
        STORAGE_KEYS.simplesCtePendente
    ]);
    const pendente = storage[STORAGE_KEYS.simplesCtePendente] || {};
    const servicoPendente = pendente.servico || {};
    const placaEsperada = normalizarPlaca(
        pendente.placa || pendente.caminhao?.placa ||
        servicoPendente.codigo || servicoPendente.placa || servicoPendente.caminhao?.placa ||
        storage[STORAGE_KEYS.servicoAtual]?.codigo || storage[STORAGE_KEYS.servicoAtual]?.placa ||
        storage[STORAGE_KEYS.servicoAtual]?.caminhao?.placa
    );
    const campoPlaca = await aguardarCampoPlacaViagem(modal, TIMEOUT_ATUALIZACAO_VIAGEM_MS);

    if (!placaEsperada || !campoPlaca) return false;

    if (!placaSelecionadaConfere(campoPlaca, placaEsperada)) {
        await preencherInputTextoDigitando(campoPlaca, placaEsperada);
        const opcao = await aguardarOpcaoPlaca(placaEsperada, TIMEOUT_ATUALIZACAO_VIAGEM_MS);

        if (!opcao) {
            console.warn("Placa da viagem salva nao encontrada no autocomplete do Simples CTE.", {
                placaEsperada,
                valorAtual: campoPlaca.value,
                placeholder: campoPlaca.placeholder
            });
            return false;
        }

        await clicarElemento(opcao);
    }

    const placaAtualizada = await aguardarModalAtualizarVeiculo(modal, campoPlaca, placaEsperada, TIMEOUT_ATUALIZACAO_VIAGEM_MS);

    if (!placaAtualizada) {
        console.warn("Modal ainda nao confirmou a placa selecionada para a viagem.", {
            placaEsperada,
            valorAtual: campoPlaca.value
        });
    }

    return placaAtualizada;
}

async function aguardarCampoPlacaViagem(modal, timeout) {
    const inicio = Date.now();

    while (Date.now() - inicio < timeout) {
        const campo = encontrarCampoPlacaViagem(modal);
        if (campo && isVisivel(campo) && !campo.disabled) return campo;
        await sleep(INTERVALO_BUSCA_MS);
    }

    return null;
}

async function aguardarModalAtualizarVeiculo(modal, campo, placaEsperada, timeout) {
    const inicio = Date.now();
    let valorAnterior = "";
    let leiturasEstaveis = 0;

    while (Date.now() - inicio < timeout) {
        const modalAtual = encontrarModalDadosViagem() || modal;
        const campoAtual = encontrarCampoPlacaViagem(modalAtual) || campo;
        const valorAtual = normalizarPlaca(campoAtual?.value || campoAtual?.getAttribute("value") || "");
        const checkboxDisponivel = encontrarControleOperacaoAltoDesempenho(modalAtual);

        if (!valorAtual.startsWith(placaEsperada)) {
            leiturasEstaveis = 0;
        } else if (valorAtual === valorAnterior && checkboxDisponivel) {
            leiturasEstaveis += 1;
            if (leiturasEstaveis >= 3) return true;
        } else {
            leiturasEstaveis = 0;
        }

        valorAnterior = valorAtual;
        await sleep(250);
    }

    return false;
}

function placaSelecionadaConfere(campo, placaEsperada) {
    const placaAtual = normalizarPlaca(campo?.value || campo?.getAttribute("value") || "");
    return Boolean(placaEsperada && placaAtual.startsWith(placaEsperada));
}

function encontrarCampoPlacaViagem(modal) {
    const porPlaceholder = Array.from(modal.querySelectorAll("input[role='combobox']"))
        .find((input) => normalizarBusca(input.placeholder).includes("PRESSIONE EM") && normalizarBusca(input.placeholder).includes("CADASTRAR"));

    if (porPlaceholder) return porPlaceholder;

    const rotulo = Array.from(modal.querySelectorAll("span, label"))
        .find((elemento) => normalizarBusca(elemento.textContent) === "VEICULO TRACAO");

    return rotulo?.parentElement?.parentElement?.querySelector("input[role='combobox']") || null;
}

async function aguardarOpcaoPlaca(placa, timeout) {
    const inicio = Date.now();

    while (Date.now() - inicio < timeout) {
        const opcao = Array.from(document.querySelectorAll("[role='option'], .MuiAutocomplete-option"))
            .filter(isVisivel)
            .find((elemento) => normalizarPlaca(elemento.textContent).startsWith(placa));

        if (opcao) return encontrarElementoClicavelOpcao(opcao);
        await sleep(INTERVALO_BUSCA_MS);
    }

    return null;
}

function inserirBotaoAutoPreencher(modalViagem) {
    const botaoInformarVale = encontrarBotaoInformarValePedagio(modalViagem);

    if (!botaoInformarVale || modalViagem.querySelector("[data-levo-auto-vale-pedagio]")) return false;

    const botao = criarBotaoAutoPreencher();
    botao.style.marginLeft = "8px";

    botao.addEventListener("click", async () => {
        botao.disabled = true;
        try {
            const viagemOk = await validarDadosViagemAntesDoBotao(modalViagem);
            if (!viagemOk) {
                atualizarBotaoErro(botao, "Confira placa/operação");
                return;
            }

            await executarPreenchimentoValePedagio(null, botao, modalViagem);
        } catch (error) {
            if (contextoExtensaoInvalidado(error)) {
                atualizarBotaoErro(botao, "Atualize a página e tente novamente");
                console.warn("A aba do Simples CTE está usando uma versão antiga da extensão. Atualize a página antes de iniciar o CIOT/MDFe.");
                return;
            }

            atualizarBotaoErro(botao, "Erro no script");
            console.error("Erro ao iniciar a automacao de Vale-Pedagio/CIOT.", error);
        }
    });

    botaoInformarVale.insertAdjacentElement("afterend", botao);

    return true;
}

function contextoExtensaoInvalidado(error) {
    return /extension context invalidated/i.test(String(error?.message || error || ""));
}

function criarBotaoAutoPreencher() {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.dataset.levoAutoValePedagio = "true";
    botao.textContent = "INICIAR MDFE/CIOT";
    botao.style.cssText = [
        "border:1px solid #d6a100",
        "background:#ffd24a",
        "color:#2b2200",
        "border-radius:8px",
        "font-weight:700",
        "font-size:14px",
        "padding:10px 14px",
        "cursor:pointer",
        "box-shadow:0 2px 8px rgba(214,161,0,.25)",
        "z-index:2147483647"
    ].join(";");

    return botao;
}

async function executarPreenchimentoValePedagio(modal, botao, modalViagem = null) {
    console.info("MDF-e/CIOT iniciado.");
    try {
        await executarFluxoValePedagio({
            atualizarStatus: (texto) => atualizarBotaoProcessando(botao, texto),
            semPedagio: async () => {
                const storage = await chrome.storage.local.get([
                    STORAGE_KEYS.servicoAtual,
                    STORAGE_KEYS.simplesCtePendente
                ]);
                return Boolean(
                    storage[STORAGE_KEYS.simplesCtePendente]?.semPedagio ||
                    storage[STORAGE_KEYS.simplesCtePendente]?.servico?.semPedagio ||
                    storage[STORAGE_KEYS.servicoAtual]?.semPedagio
                );
            },
            abrirModal: async () => {
                const modalAtual = modal || encontrarModalValePedagio();
                if (modalAtual) return modalAtual;

                const botaoInformarVale = encontrarBotaoInformarValePedagio(modalViagem);
                if (!botaoInformarVale) return null;

                botaoInformarVale.click();
                return aguardarModalValePedagio(TIMEOUT_AUTOCOMPLETE_MS);
            },
            obterDados: obterDadosValePedagio,
            preencher: (modalAlvo, dados) => preencherValePedagio(modalAlvo, dados, botao),
            abrirCiot: async () => {
                const botaoCiot = encontrarBotaoInformarCiot(modalViagem);
                if (!botaoCiot) return false;

                botaoCiot.click();
                void mostrarNotificacaoNativa({
                    titulo: "CIOT iniciado",
                    mensagem: "O formulário de emissão do CIOT foi aberto no Simples CTE."
                });
                return iniciarEmissaoNovoCiot(modalViagem);
            },
            falhar: (mensagem, dados) => {
                atualizarBotaoErro(botao, mensagem);
                if (dados) {
                    console.warn("Dados do Repom/Pedagio indisponiveis para preencher Vale-Pedagio no Simples CTE.", dados);
                }
                return false;
            }
        });
    } catch (error) {
        atualizarBotaoErro(botao, "Erro no script");
        console.error("Erro inesperado ao preencher Vale-Pedagio no Simples CTE.", error);
    }
}

async function obterDadosValePedagio() {
    const storage = await chrome.storage.local.get([
        STORAGE_KEYS.servicoAtual,
        STORAGE_KEYS.repomPedagioEmitido,
        STORAGE_KEYS.simplesCtePendente,
        STORAGE_KEYS.modoTestePedagio,
        STORAGE_KEYS.pedagioTeste,
        STORAGE_KEYS.sessao
    ]);
    const sessao = storage[STORAGE_KEYS.sessao];
    const usarPedagioTeste = storage[STORAGE_KEYS.modoTestePedagio] === true &&
        storage[STORAGE_KEYS.pedagioTeste]?.teste === true &&
        sessao?.is_admin === true && Date.now() < sessao.expiraEm;
    const pendente = storage[STORAGE_KEYS.simplesCtePendente] || {};
    const servico = storage[STORAGE_KEYS.servicoAtual] || pendente.servico || {};
    const pedagio = usarPedagioTeste
        ? storage[STORAGE_KEYS.pedagioTeste]
        : storage[STORAGE_KEYS.repomPedagioEmitido] || pendente.pedagio || {};
    const empresa = inferirEmpresa(servico, pedagio);
    const responsavel = RESPONSAVEIS_VALE_PEDAGIO[empresa] || "";
    const placa = normalizarPlaca(
        pendente.placa || pendente.caminhao?.placa || servico.codigo ||
        servico.placa || servico.caminhao?.placa
    );

    return {
        valido: Boolean(pedagio.numeroMeioPagamento && pedagio.valor && responsavel),
        fornecedor: FORNECEDOR_VALE_PEDAGIO,
        responsavel,
        eixos: placa === "MJD9E08" ? "3" : "4",
        numeroMeioPagamento: String(pedagio.numeroMeioPagamento || "").replace(/\D/g, ""),
        valorFormatado: formatarMoedaBr(pedagio.valor),
        empresa,
        placa,
        servico,
        pedagio
    };
}

async function preencherValePedagio(modal, dados, botao) {
    const campoFornecedor = encontrarInputPorPlaceholder(modal, "SELECIONE SEU FORNECEDOR DE VALE PEDAGIO");
    const campoResponsavel = encontrarInputPorPlaceholder(modal, "DIGITE PARA BUSCAR OU PRESSIONE");
    const campoEixos = encontrarInputPorPlaceholder(modal, "0");
    const campoComprovante = encontrarInputPorPlaceholder(modal, "000000000");
    const campoValor = encontrarInputPorPlaceholder(modal, "R$ 0,00");

    const camposOk = campoFornecedor && campoResponsavel && campoEixos && campoComprovante && campoValor;

    if (!camposOk) {
        console.warn("Campos do modal Dados do Vale-Pedagio nao encontrados.", {
            campos: listarCamposModal(modal),
            dados
        });
        return false;
    }

    atualizarBotaoProcessando(botao, "Fornecedor...");
    const fornecedorOk = await preencherFornecedorVale(campoFornecedor);

    atualizarBotaoProcessando(botao, "Responsavel...");
    const responsavelOk = await preencherResponsavelVale(campoResponsavel, dados.responsavel);

    atualizarBotaoProcessando(botao, "Eixos...");
    const eixosOk = await preencherEixos(campoEixos, dados.eixos);

    atualizarBotaoProcessando(botao, "Numero...");
    await preencherInputTexto(campoComprovante, dados.numeroMeioPagamento);

    atualizarBotaoProcessando(botao, "Valor...");
    await preencherInputTexto(campoValor, dados.valorFormatado);

    atualizarBotaoProcessando(botao, "Validando...");
    const fornecedorFinalOk = await garantirFornecedorValePreenchido(campoFornecedor);

    const comprovanteOk = normalizarDigitos(campoComprovante.value) === dados.numeroMeioPagamento;
    const valorOk = converterNumeroBr(campoValor.value) === converterNumeroBr(dados.valorFormatado);

    if (!fornecedorOk || !responsavelOk || !eixosOk || !fornecedorFinalOk || !comprovanteOk || !valorOk) {
        console.warn("Nem todos os campos de autocomplete do Vale-Pedagio foram confirmados.", {
            fornecedorOk,
            fornecedorFinalOk,
            responsavelOk,
            eixosOk,
            comprovanteOk,
            valorOk,
            campos: listarCamposModal(modal),
            dados
        });
        return false;
    }

    atualizarBotaoProcessando(botao, "Adicionando...");
    const botaoAdicionar = encontrarBotaoAdicionarVale(modal);

    if (!botaoAdicionar || botaoAdicionar.disabled) {
        console.warn("Botao Adicionar do modal Vale-Pedagio nao encontrado ou indisponivel.");
        return false;
    }

    botaoAdicionar.click();
    await sleep(350);

    console.log("Dados do Vale-Pedagio preenchidos automaticamente no Simples CTE.", {
        fornecedor: dados.fornecedor,
        responsavel: dados.responsavel,
        eixos: dados.eixos,
        numeroMeioPagamento: dados.numeroMeioPagamento,
        valor: dados.valorFormatado
    });

    return true;
}

function encontrarBotaoAdicionarVale(modal) {
    return Array.from(modal.querySelectorAll("button[type='submit']"))
        .filter(isVisivel)
        .find((botao) => normalizarBusca(botao.textContent) === "ADICIONAR") || null;
}

function normalizarDigitos(valor) {
    return String(valor || "").replace(/\D/g, "");
}

function atualizarBotaoProcessando(botao, texto) {
    botao.disabled = true;
    botao.textContent = texto;
    botao.style.background = "#ffd24a";
    botao.style.borderColor = "#d6a100";
    botao.style.color = "#2b2200";
}

function atualizarBotaoSucesso(botao, texto) {
    botao.disabled = false;
    botao.textContent = texto;
    botao.style.background = "#087443";
    botao.style.borderColor = "#087443";
    botao.style.color = "#fff";
}

function atualizarBotaoErro(botao, texto) {
    botao.disabled = false;
    botao.textContent = texto;
    botao.style.background = "#b42318";
    botao.style.borderColor = "#b42318";
    botao.style.color = "#fff";
}

async function preencherAutocomplete(input, texto, opcoes = {}) {
    if (valorCampoConfere(input, texto)) return true;

    await preencherInputTexto(input, texto);

    const opcao = opcoes.exato
        ? await aguardarOpcaoAutocompleteExata(texto, opcoes.timeout || TIMEOUT_AUTOCOMPLETE_MS)
        : await aguardarOpcaoAutocomplete(texto, opcoes.timeout || TIMEOUT_AUTOCOMPLETE_MS);

    if (opcao) {
        await clicarElemento(opcao);
        await sleep(450);
        input.blur?.();
    }

    return aguardarValorAutocomplete(input, texto, 3500);
}

async function preencherFornecedorVale(input) {
    if (valorFornecedorValeConfere(input)) return true;

    await abrirOpcoesAutocomplete(input);

    let opcao = await aguardarOpcaoAutocomplete("REPOM", 2500);

    if (!opcao) {
        await preencherInputTextoDigitando(input, "REPOM");
        opcao = await aguardarOpcaoAutocomplete("REPOM", 7000);
    }

    if (opcao) {
        await clicarElemento(opcao);
        await sleep(650);
        input.blur?.();
    } else {
        await confirmarCampoComTeclado(input);
    }

    return aguardarValorFornecedorVale(input, 3500);
}

async function preencherResponsavelVale(input, responsavel) {
    if (valorResponsavelValeConfere(input, responsavel)) return true;

    const nomeEmpresa = String(responsavel || "").split("-")[0].trim();

    await abrirOpcoesAutocomplete(input);
    await preencherInputTextoDigitando(input, nomeEmpresa);

    let opcao = await aguardarOpcaoResponsavelVale(responsavel, TIMEOUT_AUTOCOMPLETE_MS);

    if (!opcao) {
        const cnpj = String(responsavel || "").match(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/)?.[0] || "";

        if (cnpj) {
            await preencherInputTextoDigitando(input, cnpj);
            opcao = await aguardarOpcaoResponsavelVale(responsavel, TIMEOUT_AUTOCOMPLETE_MS);
        }
    }

    if (!opcao) {
        console.warn("Opcao correta do responsavel pelo Vale-Pedagio nao encontrada.", {
            responsavel,
            valorDigitado: input.value
        });
        return false;
    }

    await clicarElemento(opcao);
    await sleep(500);
    input.blur?.();

    return aguardarValorResponsavelVale(input, responsavel, 3500);
}

async function aguardarOpcaoResponsavelVale(responsavel, timeout) {
    const inicio = Date.now();
    const esperado = normalizarBusca(responsavel);
    const cnpjEsperado = String(responsavel || "").replace(/\D/g, "").slice(-14);
    const nomeEsperado = normalizarBusca(String(responsavel || "").split("-")[0]);

    while (Date.now() - inicio < timeout) {
        const opcao = Array.from(document.querySelectorAll([
            "[role='option']",
            ".MuiAutocomplete-option",
            ".MuiAutocomplete-popper li",
            "[role='listbox'] li"
        ].join(",")))
            .filter(isVisivel)
            .find((elemento) => {
                const texto = normalizarBusca(elemento.textContent);
                const documento = String(elemento.textContent || "").replace(/\D/g, "");

                return texto === esperado || (
                    texto.includes(nomeEsperado) &&
                    Boolean(cnpjEsperado) &&
                    documento.includes(cnpjEsperado)
                );
            });

        if (opcao) return encontrarElementoClicavelOpcao(opcao);

        await sleep(INTERVALO_BUSCA_MS);
    }

    return null;
}

async function aguardarValorResponsavelVale(input, responsavel, timeout) {
    const inicio = Date.now();

    while (Date.now() - inicio < timeout) {
        if (valorResponsavelValeConfere(input, responsavel)) return true;

        await sleep(INTERVALO_BUSCA_MS);
    }

    return false;
}

function valorResponsavelValeConfere(input, responsavel) {
    const atual = normalizarBusca(input.value || input.getAttribute("value") || "");
    const nomeEsperado = normalizarBusca(String(responsavel || "").split("-")[0]);
    const cnpjEsperado = String(responsavel || "").replace(/\D/g, "").slice(-14);
    const documentoAtual = String(input.value || input.getAttribute("value") || "").replace(/\D/g, "");

    return atual.includes(nomeEsperado) &&
        Boolean(cnpjEsperado) &&
        documentoAtual.includes(cnpjEsperado);
}

async function garantirFornecedorValePreenchido(input) {
    if (await aguardarValorFornecedorVale(input, 700)) return true;

    return preencherFornecedorVale(input);
}

async function garantirAutocompletePreenchido(input, texto, opcoes = {}) {
    if (await aguardarValorAutocomplete(input, texto, 600)) return true;

    await preencherAutocomplete(input, texto, opcoes);
    input.blur?.();
    await sleep(350);

    return aguardarValorAutocomplete(input, texto, opcoes.timeout || 3500);
}

async function preencherEixos(input, eixos) {
    if (valorCampoConfere(input, eixos)) return true;

    await abrirOpcoesAutocomplete(input);

    const opcao = await aguardarOpcaoEixos(eixos, 3500);

    if (opcao) {
        await clicarElemento(opcao);
        await sleep(250);
    } else {
        await preencherInputTexto(input, eixos);
        await confirmarCampoComTeclado(input);
    }

    return aguardarValorCampo(input, eixos, 2500);
}

async function abrirOpcoesAutocomplete(input) {
    input.scrollIntoView?.({
        behavior: "instant",
        block: "center"
    });
    await sleep(100);
    input.focus?.();
    input.click?.();

    const botaoAbrir = input.closest(".MuiInputBase-root, .MuiAutocomplete-root, .MuiFormControl-root")
        ?.querySelector("button[aria-label='Open'], .MuiAutocomplete-popupIndicator");

    botaoAbrir?.click?.();
    await sleep(250);
}

async function aguardarOpcaoAutocomplete(texto, timeout) {
    const inicio = Date.now();

    while (Date.now() - inicio < timeout) {
        const opcao = encontrarOpcaoAutocomplete(texto);

        if (opcao) return opcao;

        await sleep(INTERVALO_BUSCA_MS);
    }

    return null;
}

function encontrarOpcaoAutocomplete(texto) {
    const busca = normalizarBusca(texto);
    const palavras = busca.split(/\s+/).filter((palavra) => palavra.length > 1);

    return Array.from(document.querySelectorAll([
        "[role='option']",
        "[role='listbox'] *",
        ".MuiAutocomplete-popper *",
        ".MuiAutocomplete-option",
        ".MuiMenuItem-root",
        ".MuiPaper-root li"
    ].join(",")))
        .filter(isVisivel)
        .map((elemento) => ({
            elemento: encontrarElementoClicavelOpcao(elemento),
            texto: normalizarBusca(elemento.textContent),
            tamanho: textoLimpo(elemento.textContent).length
        }))
        .filter((item) =>
            item.texto.includes(busca) ||
            palavras.every((palavra) => item.texto.includes(palavra))
        )
        .sort((a, b) => a.tamanho - b.tamanho)[0]?.elemento || null;
}

async function aguardarOpcaoAutocompleteExata(texto, timeout) {
    const inicio = Date.now();
    const busca = normalizarBusca(texto);
    const buscaCompacta = compactarBusca(texto);

    while (Date.now() - inicio < timeout) {
        const opcao = Array.from(document.querySelectorAll([
            "[role='option']",
            "[role='listbox'] *",
            ".MuiAutocomplete-popper *",
            ".MuiAutocomplete-option",
            ".MuiMenuItem-root",
            ".MuiPaper-root li"
        ].join(",")))
            .filter(isVisivel)
            .find((elemento) => {
                const textoOpcao = normalizarBusca(elemento.textContent);
                const textoCompacto = compactarBusca(elemento.textContent);

                return textoOpcao === busca || textoCompacto === buscaCompacta;
            });

        if (opcao) return encontrarElementoClicavelOpcao(opcao);

        await sleep(INTERVALO_BUSCA_MS);
    }

    return null;
}

async function aguardarOpcaoEixos(eixos, timeout) {
    const inicio = Date.now();
    const busca = normalizarBusca(eixos);

    while (Date.now() - inicio < timeout) {
        const opcao = Array.from(document.querySelectorAll([
            "[role='option']",
            "[role='listbox'] *",
            ".MuiAutocomplete-popper *",
            ".MuiAutocomplete-option",
            ".MuiMenuItem-root",
            ".MuiPaper-root li"
        ].join(",")))
            .filter(isVisivel)
            .map((elemento) => ({
                elemento: encontrarElementoClicavelOpcao(elemento),
                texto: normalizarBusca(elemento.textContent)
            }))
            .find((item) => item.texto === busca || item.texto.startsWith(`${busca} `) || item.texto.includes(`${busca} EIX`));

        if (opcao?.elemento) return opcao.elemento;

        await sleep(INTERVALO_BUSCA_MS);
    }

    return null;
}

function encontrarModalValePedagio() {
    const titulo = Array.from(document.querySelectorAll("h1, h2, h3, h4, span, div, p"))
        .filter(isVisivel)
        .find((elemento) => normalizarBusca(elemento.textContent).includes("DADOS DO VALE PEDAGIO"));
    const modalPorTitulo = encontrarContainerModal(titulo);

    if (modalPorTitulo && isVisivel(modalPorTitulo)) return modalPorTitulo;

    const modalPorCamposGlobais = encontrarModalPorCamposGlobais();

    if (modalPorCamposGlobais) return modalPorCamposGlobais;

    const modalPorCampos = Array.from(document.querySelectorAll(".MuiDialog-paper, .MuiPaper-root, .MuiDialogContent-root, [role='dialog'], form"))
        .filter(isVisivel)
        .find((elemento) =>
            encontrarInputPorPlaceholder(elemento, "SELECIONE SEU FORNECEDOR DE VALE PEDAGIO") &&
            encontrarInputPorPlaceholder(elemento, "000000000") &&
            encontrarInputPorPlaceholder(elemento, "R$ 0,00")
        );

    if (modalPorCampos) return encontrarContainerModal(modalPorCampos) || modalPorCampos;

    return Array.from(document.querySelectorAll(".MuiDialog-paper, .MuiPaper-root, .MuiDialogContent-root, [role='dialog'], form"))
        .filter(isVisivel)
        .find((elemento) => normalizarBusca(elemento.textContent).includes("DADOS DO VALE PEDAGIO")) || null;
}

function encontrarModalDadosViagem() {
    const titulo = Array.from(document.querySelectorAll("h1, h2, h3, h4, span, div, p"))
        .filter(isVisivel)
        .filter((elemento) => normalizarBusca(elemento.textContent).includes("INFORME OS DADOS DA VIAGEM"))
        .sort((a, b) => textoLimpo(a.textContent).length - textoLimpo(b.textContent).length)[0];

    const modal = encontrarContainerModal(titulo);
    return modal && isVisivel(modal) ? modal : null;
}

function encontrarBotaoInformarValePedagio(modalViagem) {
    return Array.from(modalViagem?.querySelectorAll("button") || [])
        .filter(isVisivel)
        .find((botao) => normalizarBusca(botao.textContent) === "INFORMAR VALE PEDAGIO") || null;
}

function encontrarBotaoInformarCiot(modalViagem) {
    return Array.from(modalViagem?.querySelectorAll("button") || [])
        .filter(isVisivel)
        .find((botao) => botao.id === "tour-mdfe-ciot" || normalizarBusca(botao.textContent) === "INFORMAR CIOT") || null;
}

async function iniciarEmissaoNovoCiot(modalViagem) {
    return executarFluxoCiot({
        registrarEstado: registrarEstadoCiot,
        aguardarEscolha: () => aguardarModalPorTitulo("COMO DESEJA INFORMAR O CIOT", TIMEOUT_AUTOCOMPLETE_MS),
        encontrarOpcaoNovo(modal) {
            return Array.from(modal.querySelectorAll("button"))
                .filter(isVisivel)
                .find((botao) => normalizarBusca(botao.textContent).includes("EMITIR NOVO CIOT") && !botao.disabled) || null;
        },
        abrirNovo: (botao) => botao.click(),
        aguardarNovo: () => aguardarModalPorTitulo("NOVO CIOT", TIMEOUT_AUTOCOMPLETE_MS),
        conferirDados: conferirDadosOperacaoCiot,
        marcarRetornoVazio: marcarCheckboxRetornoVazio,
        marcarAltoDesempenho: garantirOperacaoAltoDesempenhoMarcada,
        avancarParaPercurso: avancarEtapaCiot,
        aguardarPercurso: () => aguardarModalPercursoCiot(TIMEOUT_AUTOCOMPLETE_MS),
        preencherDistanciaPercurso: preencherDistanciaPercorridaCiot,
        avancarAposPercurso: avancarEtapaCiot,
        validarValorTotal: validarValorTotalCiot,
        emitirCiot: emitirCiotValidado,
        async falhar(mensagem) {
            await registrarEstadoCiot("erro", mensagem);
            console.warn(mensagem);
            return false;
        }
    });
}

async function avancarEtapaCiot(modal) {
    const botao = await aguardarBotaoProximoCiot(modal, TIMEOUT_AUTOCOMPLETE_MS);
    if (!botao) return false;

    await clicarElemento(botao);
    await sleep(250);
    return true;
}

async function validarValorTotalCiot() {
    const inicio = Date.now();
    let modal = null;
    let campoValor = null;
    let valorResumo = "";
    let valorInput = "";

    while (Date.now() - inicio < TIMEOUT_AUTOCOMPLETE_MS) {
        modal = Array.from(document.querySelectorAll("[role='dialog'], .MuiDialog-paper"))
            .filter(isVisivel)
            .find((elemento) => elemento.querySelector("input[placeholder='Informe o valor total']")) || null;

        if (modal) {
            campoValor = modal.querySelector("input[placeholder='Informe o valor total']");
            valorInput = campoValor?.value || campoValor?.getAttribute("value") || "";
            const spansValor = Array.from(modal.querySelectorAll("span[class*='Typography-titleMD'], span"))
                .filter(isVisivel)
                .map((elemento) => textoLimpo(elemento.textContent).replace(/\u00a0/g, " "))
                .filter((texto) => /^R\$\s*[\d.]+(?:,\d{2})$/.test(texto));
            valorResumo = spansValor.find((texto) => converterValorParaCentavos(texto) !== null) || "";

            if (campoValor && valorResumo) break;
        }

        await sleep(INTERVALO_BUSCA_MS);
    }

    const resumoCentavos = converterValorParaCentavos(valorResumo);
    const inputCentavos = converterValorParaCentavos(valorInput);
    if (resumoCentavos === null || inputCentavos === null) {
        const aviso = `CIOT nao emitido: nao foi possivel conferir o valor total (resumo: ${valorResumo || "nao encontrado"}; campo: ${valorInput || "nao encontrado"}).`;
        await registrarAvisoCiot(aviso);
        const detalhes = { modalEncontrado: Boolean(modal) };
        console.warn(`${aviso} ${JSON.stringify(detalhes)}`);
        notificarAvisoCiot(aviso, "levo-ciot-valor-indisponivel");
        return false;
    }

    if (resumoCentavos !== inputCentavos) {
        const aviso = `CIOT nao emitido: valor do resumo ${valorResumo} difere do campo Informe o valor total ${valorInput}.`;
        await registrarAvisoCiot(aviso);
        const detalhes = { valorResumoCentavos: resumoCentavos, valorCampoCentavos: inputCentavos };
        console.warn(`${aviso} ${JSON.stringify(detalhes)}`);
        notificarAvisoCiot(aviso, "levo-ciot-valor-divergente");
        return false;
    }

    console.log("Valor total do CIOT confere com o resumo.", { valor: valorInput });
    return true;
}

function converterValorParaCentavos(valor) {
    const numero = converterNumeroBr(valor);
    return Number.isFinite(numero) ? Math.round(numero * 100) : null;
}

async function emitirCiotValidado() {
    const inicio = Date.now();

    while (Date.now() - inicio < TIMEOUT_AUTOCOMPLETE_MS) {
        const modal = Array.from(document.querySelectorAll("[role='dialog'], .MuiDialog-paper"))
            .filter(isVisivel)
            .find((elemento) => elemento.querySelector("input[placeholder='Informe o valor total']"));
        const botao = Array.from(modal?.querySelectorAll("button[type='submit']") || [])
            .filter(isVisivel)
            .find((elemento) => !elemento.disabled && elemento.getAttribute("aria-disabled") !== "true" &&
                normalizarBusca(elemento.textContent).includes("SALVAR E EMITIR CIOT"));

        if (botao) {
            await clicarElemento(botao);
            console.log("CIOT emitido apos conferir o valor total.");
            return true;
        }

        await sleep(INTERVALO_BUSCA_MS);
    }

    return false;
}

async function aguardarModalPercursoCiot(timeout) {
    const inicio = Date.now();

    while (Date.now() - inicio < timeout) {
        const modais = Array.from(document.querySelectorAll("[role='dialog'], .MuiDialog-paper"))
            .filter(isVisivel);
        const modal = modais.find((elemento) => encontrarCampoDistanciaPercursoCiot(elemento));

        if (modal) return modal;
        await sleep(INTERVALO_BUSCA_MS);
    }

    return null;
}

async function preencherDistanciaPercorridaCiot(modal) {
    const distancia = await obterDistanciaCteParaCiot();
    const campo = await aguardarCampoDistanciaPercursoCiot(modal, TIMEOUT_AUTOCOMPLETE_MS);

    if (!Number.isFinite(distancia) || distancia <= 0 || !campo) {
        console.warn("Distancia do CTE ou campo Distancia percorrida nao disponivel no CIOT.", {
            distancia,
            campoEncontrado: Boolean(campo)
        });
        return false;
    }

    const valor = formatarDistanciaCiot(distancia);
    await preencherInputTexto(campo, valor);

    const inicio = Date.now();
    while (Date.now() - inicio < TIMEOUT_AUTOCOMPLETE_MS) {
        if (converterNumeroBr(campo.value) === distancia) return true;
        await sleep(INTERVALO_BUSCA_MS);
    }

    console.warn("Distancia percorrida nao foi confirmada no modal do CIOT.", {
        distanciaEsperada: valor,
        valorAtual: campo.value
    });
    return false;
}

async function obterDistanciaCteParaCiot() {
    const storage = await chrome.storage.local.get([
        STORAGE_KEYS.simplesCtePendente,
        STORAGE_KEYS.servicoAtual
    ]);
    const pendente = storage[STORAGE_KEYS.simplesCtePendente] || {};
    const servico = pendente.servico || storage[STORAGE_KEYS.servicoAtual] || {};
    const distancia = pendente.distanciaFrete ??
        servico.destinoPedagio?.distancia ??
        servico.produtorKm?.distancia ??
        servico.produtorKm?.distanciaPagamento ??
        servico.distanciaPagamento ??
        servico.kmPagamento ??
        servico.resumo?.distanciaPagamento ??
        servico.resumo?.kmPagamento;
    const numero = converterNumeroBr(distancia);

    return Number.isFinite(numero) ? numero : NaN;
}

function formatarDistanciaCiot(distancia) {
    return Number.isInteger(distancia) ? String(distancia) : String(distancia).replace(".", ",");
}

async function aguardarCampoDistanciaPercursoCiot(modal, timeout) {
    const inicio = Date.now();

    while (Date.now() - inicio < timeout) {
        const campo = encontrarCampoDistanciaPercursoCiot(modal);
        if (campo) return campo;
        await sleep(INTERVALO_BUSCA_MS);
    }

    return null;
}

function encontrarCampoDistanciaPercursoCiot(modal) {
    const rotulos = Array.from(modal.querySelectorAll("label, span, p, div"))
        .filter(isVisivel)
        .filter((elemento) => normalizarBusca(elemento.textContent).includes("DISTANCIA PERCORRIDA DA VIAGEM"))
        .sort((a, b) => textoLimpo(a.textContent).length - textoLimpo(b.textContent).length);

    for (const rotulo of rotulos) {
        let atual = rotulo;
        while (atual && atual !== modal.parentElement) {
            const campos = Array.from(atual.querySelectorAll("input:not([type='checkbox'])"))
                .filter(isVisivel);
            if (campos.length === 1) return campos[0];
            if (atual === modal) break;
            atual = atual.parentElement;
        }
    }

    return null;
}

async function aguardarBotaoProximoCiot(modal, timeout) {
    const inicio = Date.now();

    while (Date.now() - inicio < timeout) {
        const botoes = Array.from(modal.querySelectorAll("button"))
            .filter(isVisivel)
            .filter((botao) => !botao.disabled && botao.getAttribute("aria-disabled") !== "true");
        const botao = botoes.find((item) => normalizarBusca(item.textContent) === "PROXIMO");

        if (botao) return botao;
        await sleep(INTERVALO_BUSCA_MS);
    }

    return null;
}

async function marcarCheckboxRetornoVazio(modalNovoCiot) {
    const checkbox = encontrarCheckboxRotulado(modalNovoCiot, "RETORNO VAZIO");
    if (!checkbox) return false;

    if (!checkbox.checked) {
        const controleMUI = checkbox.closest(".MuiCheckbox-root");
        (controleMUI || checkbox).click();
        await aguardarCheckboxMarcado(checkbox, 1200);
        if (!checkbox.checked) {
            checkbox.click();
            await aguardarCheckboxMarcado(checkbox, 1200);
        }
    }

    if (!checkbox.checked) {
        console.warn("Checkbox Retorno vazio nao ficou marcado.", {
            rotulo: textoLimpo(checkbox.closest("label")?.textContent),
            modal: textoLimpo(modalNovoCiot.textContent).slice(0, 500)
        });
        return false;
    }

    console.log("Dados do CIOT conferidos e Retorno vazio marcado.");
    return true;
}

async function registrarEstadoCiot(ciotEtapa, ciotErro = "") {
    const storage = await chrome.storage.local.get(STORAGE_KEYS.simplesCtePendente);
    const pendente = storage[STORAGE_KEYS.simplesCtePendente];
    if (!pendente) return;

    await chrome.storage.local.set({
        [STORAGE_KEYS.simplesCtePendente]: {
            ...pendente,
            ciotEtapa,
            ciotErro,
            ...(ciotEtapa === "abrindo_escolha" ? { ciotAviso: "", ciotAvisoEm: null } : {}),
            atualizadoEm: Date.now()
        }
    });
}

async function registrarAvisoCiot(ciotAviso) {
    const storage = await chrome.storage.local.get(STORAGE_KEYS.simplesCtePendente);
    const pendente = storage[STORAGE_KEYS.simplesCtePendente];
    if (!pendente) return;

    await chrome.storage.local.set({
        [STORAGE_KEYS.simplesCtePendente]: {
            ...pendente,
            ciotAviso,
            ciotAvisoEm: Date.now(),
            atualizadoEm: Date.now()
        }
    });
}

function notificarAvisoCiot(mensagem, id) {
    void mostrarNotificacaoNativa({
        titulo: "LEVO AUTO — CIOT",
        mensagem,
        id
    });
}

async function conferirDadosOperacaoCiot(modal) {
    const storage = await chrome.storage.local.get([
        STORAGE_KEYS.servicoAtual,
        STORAGE_KEYS.simplesCtePendente
    ]);
    const pendente = storage[STORAGE_KEYS.simplesCtePendente] || {};
    const servico = storage[STORAGE_KEYS.servicoAtual] || pendente.servico || {};
    const grupo = pendente.grupoCte || servico.grupoCte || {};
    const placaEsperada = normalizarPlaca(
        pendente.placa || servico.codigo || servico.placa || servico.caminhao?.placa
    );
    const pesoEsperado = obterPesoEsperadoCiot(pendente, grupo, servico);
    const campoPlaca = encontrarCampoRotulado(modal, "VEICULO TRACAO", "input[role='combobox']");
    const campoPeso = encontrarCampoRotulado(modal, "PESO DA CARGA", "input:not([type='checkbox'])");
    const placaAtualTexto = textoLimpo(campoPlaca?.value || "");
    const placaAtual = normalizarPlaca(placaAtualTexto.split(/\s+-\s+/)[0]);
    const pesoAtual = converterNumeroBr(campoPeso?.value);
    const placaOk = Boolean(placaEsperada && placaAtual === placaEsperada);
    const pesoOk = Number.isFinite(pesoEsperado) && Number.isFinite(pesoAtual) && pesoAtual === pesoEsperado;

    if (!placaOk || !pesoOk) {
        const motivos = [];
        if (!placaOk) motivos.push(`placa esperada ${placaEsperada || "indisponivel"}, encontrada ${textoLimpo(campoPlaca?.value) || "vazia"}`);
        if (!pesoOk) motivos.push(`peso esperado ${Number.isFinite(pesoEsperado) ? pesoEsperado : "indisponivel"} kg, encontrado ${textoLimpo(campoPeso?.value) || "vazio"}`);
        const aviso = `Divergência de dados do CIOT: ${motivos.join("; ")}`;
        await registrarAvisoCiot(aviso);
        const dadosDivergentes = [!placaOk && "placa", !pesoOk && "peso"].filter(Boolean);
        const mensagemAviso = dadosDivergentes.length === 1 && dadosDivergentes[0] === "peso"
            ? "Aviso de CIOT: peso diverge dos dados do CTE; continuando a automacao."
            : `Aviso de CIOT: ${dadosDivergentes.join(" e ")} ${dadosDivergentes.length > 1 ? "divergem" : "diverge"} dos dados do CTE; continuando a automacao.`;
        const detalhes = {
            ...(!placaOk ? { placaEsperada, placaAtual: placaAtualTexto } : {}),
            ...(!pesoOk ? {
                pesoEsperado,
                pesoAtual: campoPeso?.value || ""
            } : {})
        };
        console.warn(`${mensagemAviso} ${JSON.stringify(detalhes)}`);
        notificarAvisoCiot(`${mensagemAviso} ${aviso}`, "levo-ciot-placa-peso-divergente");
    }

    return true;
}

function obterPesoEsperadoCiot(pendente, grupo, servico) {
    const peso = grupo.pesoTotal ??
        pendente.grupoCte?.pesoTotal ??
        pendente.servico?.grupoCte?.pesoTotal ??
        pendente.servico?.resumo?.pesoTotal ??
        pendente.resumo?.pesoTotal ??
        servico.grupoCte?.pesoTotal ??
        servico.resumo?.pesoTotal ??
        servico.pesoTotal;
    if (peso !== undefined && peso !== null && peso !== "") {
        return typeof peso === "number" ? peso : converterNumeroBr(peso);
    }

    const notas = grupo.nfs || pendente.grupoCte?.nfs || [];
    if (!notas.length) return NaN;
    const total = notas.reduce((soma, nf) => soma + Number(nf.pesoLiquido || nf.quantidade || 0), 0);
    return total > 0 ? total : NaN;
}

function encontrarCampoRotulado(escopo, rotuloEsperado, seletorCampo) {
    const rotulo = Array.from(escopo.querySelectorAll("span, label, p, div"))
        .filter(isVisivel)
        .find((elemento) => normalizarBusca(elemento.textContent) === rotuloEsperado);
    if (!rotulo) return null;

    let atual = rotulo;
    while (atual && atual !== escopo.parentElement) {
        const campos = Array.from(atual.querySelectorAll(seletorCampo)).filter(isVisivel);
        if (campos.length === 1) return campos[0];
        if (atual === escopo) break;
        atual = atual.parentElement;
    }
    return null;
}

function encontrarCheckboxRotulado(escopo, rotuloEsperado) {
    const rotulo = Array.from(escopo.querySelectorAll("label"))
        .filter(isVisivel)
        .find((elemento) => normalizarBusca(elemento.textContent).includes(rotuloEsperado));
    return rotulo?.querySelector("input[type='checkbox']") || null;
}

async function aguardarCheckboxMarcado(checkbox, timeout) {
    const inicio = Date.now();
    while (Date.now() - inicio < timeout) {
        if (checkbox.checked) return true;
        await sleep(50);
    }
    return checkbox.checked;
}

async function aguardarModalPorTitulo(titulo, timeout) {
    const inicio = Date.now();
    while (Date.now() - inicio < timeout) {
        const modal = Array.from(document.querySelectorAll("[role='dialog'], .MuiDialog-paper"))
            .filter(isVisivel)
            .find((elemento) => Array.from(elemento.querySelectorAll("h1, h2, h3, h4, [role='heading']"))
                .some((cabecalho) => normalizarBusca(cabecalho.textContent).includes(titulo)));
        if (modal) return modal;
        await sleep(INTERVALO_BUSCA_MS);
    }
    return null;
}

async function aguardarModalValePedagio(timeout) {
    const inicio = Date.now();

    while (Date.now() - inicio < timeout) {
        const modal = encontrarModalValePedagio();
        if (modal) return modal;
        await sleep(INTERVALO_BUSCA_MS);
    }

    return null;
}

function encontrarModalPorCamposGlobais() {
    const campoFornecedor = encontrarInputPorPlaceholder(document, "SELECIONE SEU FORNECEDOR DE VALE PEDAGIO");
    const campoComprovante = encontrarInputPorPlaceholder(document, "000000000");
    const campoValor = encontrarInputPorPlaceholder(document, "R$ 0,00");

    if (!campoFornecedor || !campoComprovante || !campoValor) return null;

    return encontrarContainerModal(campoFornecedor) ||
        encontrarContainerModal(campoComprovante) ||
        encontrarContainerComum([campoFornecedor, campoComprovante, campoValor]);
}

function encontrarContainerModal(elemento) {
    return elemento?.closest?.(".MuiDialog-paper, .MuiPaper-root, [role='dialog'], .line-modal-dialog, form") || null;
}

function encontrarContainerComum(elementos) {
    const [primeiro, ...restante] = elementos;
    let atual = primeiro?.parentElement || null;

    while (atual && atual !== document.body) {
        if (restante.every((elemento) => atual.contains(elemento)) && isVisivel(atual)) {
            return atual;
        }

        atual = atual.parentElement;
    }

    return document.body;
}

function encontrarAreaAcoesValePedagio(modal) {
    const acoes = Array.from(modal.querySelectorAll(".MuiDialogActions-root, [class*='DialogActions']"))
        .filter(isVisivel)
        .sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top)[0];

    if (acoes) return acoes;

    const botaoAdicionar = Array.from(modal.querySelectorAll("button"))
        .filter(isVisivel)
        .find((botao) => normalizarBusca(botao.textContent).includes("ADICIONAR"));

    if (botaoAdicionar?.parentElement) return botaoAdicionar.parentElement;

    const form = modal.querySelector("form");

    if (form && isVisivel(form)) return form;

    return modal;
}

function encontrarInputPorPlaceholder(raiz, placeholder) {
    const busca = normalizarBusca(placeholder);

    return Array.from(raiz.querySelectorAll("input"))
        .filter(isVisivel)
        .filter((input) => !input.disabled && !input.readOnly)
        .find((input) => normalizarBusca(input.placeholder).includes(busca)) || null;
}

async function preencherInputTexto(input, texto) {
    input.scrollIntoView?.({
        behavior: "instant",
        block: "center"
    });
    await sleep(120);
    input.focus?.();
    setValorNativo(input, "");
    dispararEventos(input);
    await sleep(80);
    setValorNativo(input, texto);
    input.dispatchEvent(new InputEvent("input", {
        bubbles: true,
        inputType: "insertText",
        data: texto
    }));
    dispararEventos(input, ["change"]);
    await sleep(150);
}

async function preencherInputTextoDigitando(input, texto) {
    input.scrollIntoView?.({
        behavior: "instant",
        block: "center"
    });
    await sleep(120);
    input.focus?.();
    setValorNativo(input, "");
    dispararEventos(input);
    await sleep(100);

    let acumulado = "";

    for (const caractere of texto) {
        acumulado += caractere;
        input.dispatchEvent(new KeyboardEvent("keydown", {
            key: caractere,
            bubbles: true
        }));
        setValorNativo(input, acumulado);
        input.dispatchEvent(new InputEvent("input", {
            bubbles: true,
            inputType: "insertText",
            data: caractere
        }));
        input.dispatchEvent(new KeyboardEvent("keyup", {
            key: caractere,
            bubbles: true
        }));
        await sleep(80);
    }

    dispararEventos(input, ["change"]);
    await sleep(250);
}

async function clicarElemento(elemento) {
    elemento.scrollIntoView?.({
        behavior: "instant",
        block: "center"
    });
    await sleep(120);
    ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach((tipo) => {
        elemento.dispatchEvent(new MouseEvent(tipo, {
            bubbles: true,
            cancelable: true,
            view: window
        }));
    });
}

function encontrarElementoClicavelOpcao(elemento) {
    return elemento.closest?.("[role='option'], .MuiAutocomplete-option, .MuiMenuItem-root, li, button") || elemento;
}

async function confirmarCampoComTeclado(input) {
    ["ArrowDown", "Enter", "Tab"].forEach((key) => {
        input.dispatchEvent(new KeyboardEvent("keydown", {
            key,
            code: key,
            bubbles: true
        }));
    });
    await sleep(150);
    input.blur?.();
}

function dispararEventos(elemento, eventos = ["input", "change"]) {
    eventos.forEach((evento) => {
        elemento.dispatchEvent(new Event(evento, { bubbles: true }));
    });
}

function setValorNativo(elemento, valor) {
    const prototype = elemento instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");

    if (descriptor?.set) {
        descriptor.set.call(elemento, valor);
        return;
    }

    elemento.value = valor;
}

function inferirEmpresa(servico, pedagio) {
    const texto = normalizar([
        servico.resumo?.emitente,
        servico.nfs?.[0]?.emitente,
        servico.emitente,
        pedagio.empresa
    ].filter(Boolean).join(" "));

    if (texto.includes("PLUMA")) return "PLUMA";
    if (texto.includes("PLUSVAL")) return "PLUSVAL";
    return "";
}

function formatarMoedaBr(valor) {
    if (typeof valor === "number") {
        return valor.toLocaleString("pt-BR", {
            style: "currency",
            currency: "BRL"
        });
    }

    const texto = String(valor || "").trim();

    if (texto.startsWith("R$")) return texto;

    const numero = converterNumeroBr(valor);

    if (!Number.isFinite(numero)) return texto;

    return numero.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL"
    });
}

function converterNumeroBr(valor) {
    if (typeof valor === "number") return valor;

    const texto = String(valor || "")
        .replace(/[^\d,.-]/g, "")
        .trim();

    if (!texto) return NaN;

    const temVirgula = texto.includes(",");
    const temPonto = texto.includes(".");

    if (temVirgula) {
        return Number(texto.replace(/\./g, "").replace(",", "."));
    }

    if (temPonto) {
        const partes = texto.split(".");
        const ultimaParte = partes[partes.length - 1] || "";

        if (ultimaParte.length === 2) {
            return Number(texto);
        }

        return Number(texto.replace(/\./g, ""));
    }

    return Number(texto);
}

function normalizarPlaca(valor) {
    return String(valor || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function listarCamposModal(modal) {
    return Array.from(modal.querySelectorAll("input"))
        .filter(isVisivel)
        .map((input) => ({
            placeholder: input.placeholder,
            valor: input.value,
            id: input.id,
            role: input.getAttribute("role") || ""
        }));
}

function isVisivel(elemento) {
    if (!elemento) return false;

    const estilo = getComputedStyle(elemento);
    const rect = elemento.getBoundingClientRect();

    return estilo.display !== "none" &&
        estilo.visibility !== "hidden" &&
        Number(estilo.opacity || 1) > 0 &&
        rect.width > 0 &&
        rect.height > 0;
}

function textoLimpo(texto) {
    return String(texto || "").replace(/\s+/g, " ").trim();
}

async function aguardarValorAutocomplete(input, texto, timeout) {
    const inicio = Date.now();
    const esperado = normalizarBusca(texto);
    const palavras = esperado.split(/\s+/).filter((palavra) => palavra.length > 2);

    while (Date.now() - inicio < timeout) {
        const atual = normalizarBusca(input.value || input.getAttribute("value") || "");

        if (atual.includes(esperado) || palavras.every((palavra) => atual.includes(palavra))) {
            return true;
        }

        await sleep(INTERVALO_BUSCA_MS);
    }

    return false;
}

async function aguardarValorFornecedorVale(input, timeout) {
    const inicio = Date.now();

    while (Date.now() - inicio < timeout) {
        if (valorFornecedorValeConfere(input)) return true;

        await sleep(INTERVALO_BUSCA_MS);
    }

    return false;
}

async function aguardarValorCampo(input, texto, timeout) {
    const inicio = Date.now();
    const esperado = normalizarBusca(texto);

    while (Date.now() - inicio < timeout) {
        const atual = normalizarBusca(input.value || input.getAttribute("value") || "");

        if (atual === esperado || atual.startsWith(`${esperado} `) || atual.includes(`${esperado} EIX`)) return true;

        await sleep(INTERVALO_BUSCA_MS);
    }

    return false;
}

function valorCampoConfere(input, texto) {
    const esperado = normalizarBusca(texto);
    const atual = normalizarBusca(input.value || input.getAttribute("value") || "");

    return atual === esperado || atual.startsWith(`${esperado} `) || atual.includes(esperado);
}

function valorFornecedorValeConfere(input) {
    const atual = compactarBusca(input.value || input.getAttribute("value") || "");

    return atual.includes("REPOM");
}

function normalizarBusca(valor) {
    return normalizar(valor)
        .replace(/[^A-Z0-9]+/g, " ")
        .trim()
        .replace(/\s+/g, " ");
}

function compactarBusca(valor) {
    return normalizarBusca(valor).replace(/[^A-Z0-9]/g, "");
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
