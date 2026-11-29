# Auto-Pedágio REPOM

Extensão Chrome independente para preparar e emitir somente o vale-pedágio no
REPOM. O CT-e continua sendo tratado pela extensão LEVO AUTO.

## Recursos

- Importa um ou mais XMLs de NF-e e extrai placa, produtor, município, emitente
  e números das notas.
- Compara os destinos com a base local de produtores e KM e sugere, para o
  pedágio, o destino elegível com maior distância de ida.
- Também permite informar manualmente placa, cidade, empresa e os números das
  notas em uma única linha, separados por espaço, vírgula ou ponto e vírgula.
- Consulta o cadastro local de caminhões para sugerir a placa e mostrar o
  motorista correspondente.
- Preenche no REPOM percurso, veículo, motorista, transportadora e documentos.
- Permite escolher se a viagem será confirmada e impressa automaticamente; se
  a opção ficar desmarcada, a confirmação é feita pelo usuário no REPOM.
- Após a emissão, abre a tela de impressão do REPOM. A extensão não exibe
  histórico nem painel de últimos vales capturados.

## Instalação

1. Abra `chrome://extensions` e ative **Modo do desenvolvedor**.
2. Clique em **Carregar sem compactação**.
3. Selecione a pasta `extensão-auto-pedagio`.
4. Clique no ícone **Auto-Pedágio REPOM** para abrir a aplicação.
5. Recarregue a extensão na página de extensões depois de atualizar arquivos.

O manifesto solicita armazenamento local, acesso a abas e janelas e acesso às
páginas do REPOM em `www.repom.com.br`.

## Acesso ao REPOM

A interface não possui mais a seção para configurar credenciais. Quando o
REPOM solicitar autenticação, faça o acesso diretamente no site. Credenciais
salvas anteriormente pelo recurso removido podem continuar no armazenamento
local do Chrome; elas não são apagadas automaticamente por esta alteração.

## Usar

1. Selecione XMLs da viagem ou preencha os números das NF-e manualmente.
2. Confira placa, motorista, cidade de destino, empresa e notas.
3. Marque **Confirmar e imprimir automaticamente** apenas se quiser que a
   automação confirme a viagem no REPOM; desmarcada, a confirmação permanece
   manual.
4. Clique em **Iniciar emissão do vale-pedágio** e acompanhe a aba do REPOM.
5. Revise as informações no REPOM antes de confirmar quando a confirmação
   automática estiver desativada.

Na importação de XMLs, a extensão impede agrupar arquivos com placas diferentes.
Na entrada manual, os números são enviados individualmente e não precisam ser
sequenciais. Informe-os no campo em uma linha, separados por espaço, vírgula ou
ponto e vírgula. A cidade e a empresa precisam ser informadas.

## Dados locais

- `data/caminhoes.json`: placas, motoristas e transportadoras usados para
  completar os dados do veículo.
- `data/produtores-km.json`: cópia local utilizada para relacionar produtores,
  cidades e distâncias. Atualizações em outras extensões não alteram esta base.

As regras de eixos seguem o roteiro do REPOM: para destino reconhecido como Três
Barras, a automação configura `EixosSuspVolta` como `2`; para os demais destinos,
mantém o valor padrão do sistema.

## Organização do código

| Caminho | Responsabilidade |
|---|---|
| `app/` | Interface, formulário e serviços de XML e produtores. |
| `automation/` | Engine e roteiro de preenchimento no REPOM. |
| `content/repom/` | Login, retomada do fluxo, navegação e impressão no REPOM. |
| `data/` | Cópias locais de caminhões e produtores/KM. |
| `shared/` | Constantes, empresas e utilitários. |
| `background.js`, `content.js` | Service worker e roteamento do script de conteúdo. |

## Limites

- Esta extensão não inicia nem preenche o Simples CTE e não gera CT-e.
- Não mantém histórico ou captura de vales anteriores na interface.
- A automação depende da interface atual do REPOM; mudanças no site podem
  exigir ajustes de seletores e etapas.
- Confira os campos da viagem antes de confirmar a emissão.
