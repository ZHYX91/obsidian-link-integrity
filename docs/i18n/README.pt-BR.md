# Link Integrity

[English](../../README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Tiếng Việt](README.vi.md) · [العربية](README.ar.md)

O Link Integrity ajuda a encontrar links que não funcionam mais e arquivos sem conexões válidas com outros arquivos do cofre do Obsidian. Ele mostra o que revisar sem alterar links nem excluir arquivos.

## Requisitos e compatibilidade

- Obsidian 1.12.7 ou posterior.
- Compatível com Obsidian para desktop e dispositivos móveis. A validação formal trata os testes no desktop e no emulador Android separadamente; aparelhos Android físicos e iOS não fazem parte desse escopo.
- Verifica apenas o Vault atual. Sites externos e recursos remotos não são verificados.

## Instalação

Abra **Configurações → Plugins não oficiais → Procurar**, procure **Link Integrity** e instale. Se ainda não aparecer no catálogo, baixe `link-integrity-<version>.zip` da [versão mais recente no GitHub](https://github.com/ZHYX91/obsidian-link-integrity/releases/latest).

Na instalação manual, coloque `main.js`, `manifest.json` e `styles.css` em `Vault/.obsidian/plugins/link-integrity/`. Depois, recarregue o Obsidian e ative o Link Integrity. Nas atualizações, substitua apenas esses três arquivos e preserve `data.json`, a menos que queira redefinir as configurações.

## Uso

1. Ative o Link Integrity nos plugins da comunidade.
2. Execute **Abrir o Link Integrity** na paleta de comandos ou abra a barra lateral pelo ícone na faixa de opções.
3. Escolha **Links quebrados** para localizar destinos ausentes ou **Arquivos isolados** para revisar arquivos sem conexões. Selecione um resultado para abrir a origem. Os filtros de arquivos isolados alteram apenas a visualização atual, sem mudar os padrões salvos.

A verificação ao iniciar vem desativada. Abrir a barra lateral ou verificar a nota atual cria o índice quando necessário. Se o Obsidian restaurar a barra lateral aberta ou se os avisos no texto estiverem ativos, a verificação pode começar ao abrir o cofre. Nas configurações gerais também há as opções **Criar índice** e **Reconstruir índice**.

Ative **Mostrar links quebrados no texto** em **Links quebrados** para ver indicações durante a leitura e a edição. A opção vem desativada e não muda a abertura dos links. Execute **Diagnosticar links quebrados na nota atual** na paleta de comandos para consultar as causas e ir até a origem. Links ainda em atualização ou sem posição precisa ficam sem marcação; confira-os na barra lateral.

### Como ler os resultados

Por exemplo, se `A.md` contém `[[B]]` e `B.md` existe, `A.md` não está isolado mesmo sem links de entrada. Se contém apenas `[[Missing]]` e não há outras conexões válidas, continua isolado; revise-o antes de considerar a exclusão.

Se `[[B#Plan]]` aponta para uma nota `B.md` que existe, mas não contém o título `Plan`, os dois arquivos estão conectados. O título ausente aparece separadamente entre os links quebrados.

Para encontrar notas para as quais nenhum outro arquivo aponta, ative o filtro “Arquivos sem links de entrada” nas configurações e selecione-o na barra lateral. Ele vem desativado. Marque um modelo independente como “Isolamento esperado” para retirá-lo da contagem principal de arquivos isolados. O arquivo e os avisos de links quebrados são mantidos.

## Capturas de tela

Revise links quebrados e arquivos isolados em uma barra lateral compacta:

![Barra lateral do Link Integrity](../assets/link-integrity-overview-en.png)

![Arquivos isolados agrupados por pasta](../assets/link-integrity-isolated-en.png)

Gerencie índice, regras de exclusão, tipos de arquivo e regras de isolamento esperado nas configurações do Obsidian:

![Configurações do Link Integrity](../assets/link-integrity-settings-en.png)

## Recursos

- Opcionalmente, sublinha com uma linha ondulada de alerta os links para arquivos, títulos e blocos cuja ausência foi confirmada.
- Encontra links internos para arquivos, títulos e blocos ausentes em Markdown, incorporações, Frontmatter, Canvas e referências explícitas de arquivo em Bases.
- Encontra arquivos sem conexão válida de entrada ou saída com outro arquivo existente no Vault. Links para o próprio arquivo e URLs externas não contam como conexões do Vault.
- Avisa quando um arquivo isolado também contém links de saída quebrados, evitando que ele pareça um arquivo obviamente seguro para remover.
- Notas periódicas, modelos, notas arquivadas e itens semelhantes podem ser marcados como Isolamento esperado. Isso muda apenas a classificação nos resultados, sem alterar os links reais.
- Filtra arquivos isolados por arquivos do Obsidian, formatos de imagem, áudio, vídeo, PDF e extensões de anexos configuradas.
- Cria um índice completo quando necessário e o mantém atualizado automaticamente conforme o Vault muda.
- Abre cada problema na origem quando há navegação precisa disponível. A análise e a indexação permanecem locais.

Resultados dinâmicos de consultas Bases não são tratados automaticamente como links. Se o arquivo de destino existe, mas falta um título ou bloco, os dois arquivos continuam sendo considerados conectados e o item ausente é informado separadamente.

## Configurações

**Guia de uso** e **Relatar um problema** ficam em **Geral → Ajuda e suporte**. O guia abre no idioma atual da interface.

- **Geral**: idioma, varredura na inicialização, visualizações padrão e ações de criação/reconstrução do índice. O idioma padrão é **Seguir o Obsidian**.
- **Links quebrados**: quais problemas são mostrados e quais regras nomeadas de exclusão são usadas, com prévia das correspondências.
- **Arquivos isolados**: tipos de arquivo padrão, visualização opcional sem links de entrada, Isolamento esperado, regras de exclusão e regras de isolamento esperado.
- As regras de isolamento esperado podem combinar tipo de arquivo, uma pasta ou pasta com subpastas, formatos de data, padrões glob e expressões regulares avançadas. A predefinição de notas periódicas cobre dia, semana, mês, trimestre e ano.

**Atenção às regras avançadas de exclusão:** o «Isolamento esperado» e as regras que apenas ocultam resultados não mudam as conexões entre arquivos. A opção avançada para excluir links correspondentes da análise de conexões remove esses links da contagem e pode fazer um arquivo conectado parecer isolado. Confira as correspondências antes de aplicar.

Configurações e regras do usuário ficam em `data.json`. O índice de links calculado permanece na memória e é recriado após reiniciar.

Expanda uma regra de exclusão ou escolha **Adicionar regra de exclusão**. Defina **Âmbito**, **Critério de correspondência** e **Valor a procurar** e selecione **Prévia**. Confira as correspondências, os exemplos e a quantidade de arquivos e conexões envolvidos antes de escolher **Salvar**. As alterações ficam no rascunho; **Cancelar** descarta os ajustes. Se a regra ou o índice mudar, será preciso gerar outra prévia. Se não houver um índice atualizado, crie um em **Geral** primeiro. Regras desativadas também podem ser visualizadas para mostrar o que sua ativação afetaria.

## Limitações

- Link Integrity não exclui arquivos nem reescreve links. Texto incerto ou ambíguo não é marcado; consulte a barra lateral para outros diagnósticos.
- URLs externas ficam fora do escopo e nunca são consultadas pela rede.
- Resultados dinâmicos de Bases não contam como conexões diretas entre arquivos; apenas referências explícitas contam.
- Regras de isolamento esperado alteram apenas a classificação de arquivos já isolados. Elas não ocultam links quebrados nem removem conexões reais.

## Privacidade e segurança

A indexação é local. Link Integrity não envia o Vault, não exige conta nem altera texto. O índice derivado fica na memória.

## Desenvolvimento

[Documentação para desenvolvimento](../README.md) · [Como contribuir](../../CONTRIBUTING.md) · [Histórico de alterações](../../CHANGELOG.md) · [Política de segurança](../../SECURITY.md)

Para desenvolver, use Node.js `24.19.0` e npm `11.17.0`. Instale as dependências fixadas com `npm ci`.

## Suporte

- [Q&A](https://github.com/ZHYX91/obsidian-link-integrity/discussions/categories/q-a): Dúvidas de uso e configuração.
- [Ideas](https://github.com/ZHYX91/obsidian-link-integrity/discussions/categories/ideas): Ideias de recursos e fluxos de trabalho ainda em discussão.
- [Show and tell](https://github.com/ZHYX91/obsidian-link-integrity/discussions/categories/show-and-tell): Dicas, fluxos de trabalho e exemplos.

Use [GitHub Issues](https://github.com/ZHYX91/obsidian-link-integrity/issues/new/choose) para erros reproduzíveis e solicitações concretas. Não publique caminhos privados do Vault, conteúdo de notas, exemplos de diagnóstico ou informações pessoais.

## Licença

[MIT](../../LICENSE) © ZhengYX
