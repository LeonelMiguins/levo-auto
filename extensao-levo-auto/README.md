# LEVO AUTO

Extensão Chrome Manifest V3 que automatiza partes do fluxo operacional entre
REPOM e Simples CTE. Ela é a extensão principal do repositório.

## O que faz

- Importa vários XMLs de NF-e e extrai placa, emitente, destinatário/produtor,
  município, notas, chaves, peso e valores.
- Cruza produtor, município e empresa com a base local de produtores e KM para
  localizar distâncias e ajudar a preparar o destino da viagem.
- Agrupa as notas por produtor para iniciar os CT-es correspondentes e valida
  dados da viagem, incluindo a placa dos XMLs.
- Abre ou reutiliza as abas do REPOM e do Simples CTE e automatiza os campos
  previstos nos fluxos dos dois sites.
- Mantém configurações e dados da operação no armazenamento local da extensão.

## Instalar

1. Abra `chrome://extensions` no Chrome e ative **Modo do desenvolvedor**.
2. Clique em **Carregar sem compactação** e selecione esta pasta
   `extensao-levo-auto`.
3. Clique no ícone **LEVO AUTO** para abrir a aplicação.
4. Recarregue a extensão em `chrome://extensions` após atualizar os arquivos.

O manifesto solicita acesso às páginas do REPOM (`www.repom.com.br`) e do
Simples CTE (`app.simplescte.com.br`), além de armazenamento e gerenciamento de
abas para conduzir a automação.

## Configuração local

O arquivo `data/users.json` alimenta a autenticação local da aplicação e as
configurações por usuário. Ele pode conter credenciais: mantenha-o restrito e
não o publique. Se for necessário configurar usuários em uma instalação nova,
use `data/users.json` como referência para a estrutura esperada pelo código e
preencha os valores somente no ambiente local.

As bases incluídas nesta extensão são:

- `data/caminhoes.json`: cadastro de veículos, placas, motoristas e
  transportadoras.
- `data/produtores-km.json`: produtores, localidades e distâncias usados pela
  automação.

Esses JSONs são carregados da própria extensão por `chrome.runtime.getURL()`.
Atualizar arquivos com o mesmo nome nas outras extensões não sincroniza esta
cópia.

## Fluxo de uso

1. Entre na aplicação com o usuário configurado localmente.
2. Importe os XMLs da viagem e confira os dados extraídos, grupos de produtores
   e placa.
3. Use **Fazer REPOM** para preparar o vale-pedágio, quando aplicável.
4. Confira os dados preenchidos no REPOM e conclua conforme as opções da
   operação.
5. Use **Fazer CTE** para abrir o Simples CTE e preencher os dados do grupo de
   notas correspondente.
6. Revise as informações no sistema antes de concluir a emissão.

## Organização do código

| Caminho | Responsabilidade |
|---|---|
| `app/` | Interface e serviços locais, incluindo XML, dados, sessão e lançadores. |
| `automation/` | Engine e roteiros automatizados. |
| `content/repom/` | Integração com páginas e estado do REPOM. |
| `content/simples-cte/cte/` | Orquestração do CTe e fluxos de frete/emissão. |
| `content/simples-cte/pedagio/` | Integração da tela de viagem com Vale-Pedágio. |
| `content/simples-cte/ciot/` | Etapas do fluxo CIOT. |
| `content/simples-cte/portal/` | Seletores de modal/campos específicos do Simples CTe. |
| `content/simples-cte/*.js`, `content/simples-cte/flows/` | Pontos de entrada compatíveis que encaminham para os módulos por domínio. |
| `shared/` | Constantes, empresas e funções utilitárias comuns. |
| `data/` | Cadastros locais consumidos pela extensão. |
| `background.js`, `content.js` | Service worker e roteamento dos scripts de conteúdo. |

Os arquivos de entrada antigos foram mantidos como fachadas de compatibilidade.
Assim, as rotas do `manifest.json`, integrações já existentes e o contrato de
armazenamento continuam estáveis enquanto a implementação passa para os módulos
por domínio.

## Observações

- A automação não substitui a conferência dos dados e das telas antes de
  finalizar operações fiscais ou de pagamento.
- Alterações de interface no REPOM ou no Simples CTE podem exigir ajustes nos
  seletores e no fluxo automatizado.
- A extensão Busca de Produtores e a extensão Auto-Pedágio têm pastas e bases
  próprias; não são dependências para abrir o LEVO AUTO.
