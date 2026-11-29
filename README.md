<div align="center">
  <img src="img/mascote.png" alt="Mascote LEVO AUTO" width="150">

  # LEVO AUTO

  **Ferramentas de consulta e automação para operações de transporte**

  O repositório reúne três extensões Chrome independentes: a automação principal
  do REPOM e Simples CTE, a busca de produtores e KM, e a emissão isolada de
  vale-pedágio no REPOM.
</div>

---

## Extensões do projeto

| Extensão | Pasta | Para que serve |
|---|---|---|
| **LEVO AUTO** | [`extensao-levo-auto/`](extensao-levo-auto/README.md) | Prepara a operação no REPOM e conduz o fluxo de emissão do CT-e no Simples CTE. |
| **Busca de Produtores** | [`extensão-integrados/`](extensão-integrados/README.md) | Pesquisa produtores e exibe município, coordenadas e distância cadastrada. |
| **Auto-Pedágio REPOM** | [`extensão-auto-pedagio/`](extensão-auto-pedagio/README.md) | Emite vale-pedágio no REPOM sem iniciar ou preencher o CT-e. |

Cada extensão pode ser carregada e usada separadamente. A busca auxiliar não é
necessária para executar as outras duas.

## Instalação no Chrome

Repita estes passos para cada extensão que quiser usar:

1. Abra `chrome://extensions`.
2. Ative **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação**.
4. Selecione a pasta da extensão, por exemplo `extensao-levo-auto`.
5. Recarregue a extensão nessa página depois de atualizar seus arquivos.

As instruções específicas, configurações e limitações estão no README de cada
extensão, nos links da tabela acima.

## Estrutura do repositório

```text
levo-auto-main/
├── extensao-levo-auto/       # REPOM + Simples CTE
├── extensão-integrados/      # Pesquisa auxiliar de produtores e KM
├── extensão-auto-pedagio/    # Emissão independente no REPOM
├── img/                      # Imagens usadas nesta documentação
└── README.md
```

As bases operacionais ficam dentro das respectivas extensões. No estado atual,
`produtores-km.json` existe separadamente em cada uma das três pastas; alterações
em uma cópia não atualizam as outras automaticamente. A extensão de busca
auxiliar ainda tem o endereço de uma base `file://` configurado em
`extensão-integrados/popup.js`; confira o README dela para ajustar o caminho no
computador em que será instalada.

## Cuidados com dados locais

- `extensao-levo-auto/data/users.json` contém usuários e credenciais locais.
  Não compartilhe nem publique esse arquivo.
- As credenciais de acesso automático ao REPOM da extensão Auto-Pedágio são
  armazenadas no `chrome.storage.local` do perfil do navegador.
- Caminhões e produtores são cadastros operacionais. Revise as bases locais ao
  atualizar veículos, motoristas, empresas ou distâncias.
- A automação depende dos formulários e seletores atuais do REPOM e do Simples
  CTE. Mudanças nesses sites podem exigir atualizações no código.

## Fluxos em uma linha

```text
LEVO AUTO: XMLs NF-e -> agrupamento e validação -> REPOM -> Simples CTE
Auto-Pedágio: XMLs ou números de NF-e -> dados da viagem -> REPOM
Busca de Produtores: nome pesquisado -> produtor, município e KM
```

O Auto-Pedágio é independente e não gera CT-e. O CT-e permanece no fluxo da
extensão LEVO AUTO.

---

<div align="center">
  <strong>LEVO AUTO</strong><br>
  Ferramentas de apoio à operação de transporte.
</div>
