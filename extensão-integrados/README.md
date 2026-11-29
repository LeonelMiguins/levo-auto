# Busca de Produtores

Extensão Chrome Manifest V3 para localizar produtores cadastrados e consultar
município, coordenadas e distância em quilômetros.

## Instalação

1. Abra `chrome://extensions` no Chrome e ative **Modo do desenvolvedor**.
2. Clique em **Carregar sem compactação**.
3. Selecione a pasta `extensão-integrados`.
4. Abra os detalhes da extensão e habilite **Permitir acesso a URLs de
   arquivo**, pois a versão atual busca os dados por `file://`.
5. Recarregue a extensão após alterar o caminho ou atualizar seus arquivos.

## Configurar a base

A interface de busca está em `popup.html` e o filtro por nome está em
`popup.js`. Na versão atual, `popup.js` define a constante
`URL_PRODUTORES_COMPARTILHADOS` apontando para um caminho local `file:///...`.
Esse caminho deve apontar para o JSON que será utilizado neste computador. Use
barras `/` no caminho e mantenha `file:///` no início, por exemplo:

```js
const URL_PRODUTORES_COMPARTILHADOS =
  "file:///C:/Projetos/levo-auto-main/extens%C3%A3o-integrados/data/produtores-km.json";
```

O arquivo incluído nesta pasta é `data/produtores-km.json`. A base tem um objeto
com metadados e uma lista `produtores`; cada item pode incluir `produtor`,
`aviario`, `municipio`, `distancia`, `kmPagamento`, `coordenadas` e `empresa`.
O popup aceita tanto um array simples quanto um objeto com a propriedade
`produtores`.

> O endereço configurado no código é específico deste computador. Se a busca
> não carregar, confira o caminho, a permissão para URLs de arquivo e o console
> do popup. A base desta extensão é uma cópia local: alterações nos JSONs das
> outras extensões não são sincronizadas automaticamente.

## Usar

1. Clique no ícone **Busca de Produtores** na barra do Chrome.
2. Digite parte do nome do produtor.
3. Confira os resultados, incluindo aviário quando cadastrado, município,
   coordenadas e KM.

O filtro procura o texto digitado no nome completo formado por produtor e
aviário. Os resultados são atualizados conforme você digita.

## Arquivos

- `manifest.json`: nome, popup, permissões e acesso a arquivos locais.
- `popup.html` e `popup.css`: estrutura e apresentação do popup.
- `popup.js`: carregamento da base e busca dos produtores.
- `data/produtores-km.json`: cópia local do cadastro de produtores e distâncias.
