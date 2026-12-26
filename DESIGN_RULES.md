# Regras de Design — VoxLibro

Contrato visual do frontend do VoxLibro. Qualquer nova tela, componente ou ajuste deve seguir estas regras antes de ir para produção.

## Direção visual (Fase 1)

- **Referência:** Apple Books — minimalismo editorial em que capas e texto são protagonistas, e o cromo quase desaparece durante a leitura.
- **Cor de destaque:** Terracota (`#b8502c` no modo claro, `#e39465` no modo escuro).
- **Biblioteca:**
  - Aparência inicial: **Clara** (alternável rapidamente pelo botão de tema no cabeçalho ou entre **Clara**, **Escura** e **Automática (sistema)** no menu da conta, sincronizando a polaridade do leitor).
  - Visualização inicial: **Estante** em grade de capas 2:3 (alternável para **Lista**).
  - **Título sob a capa:** desligado por padrão (a própria capa tipográfica carrega título e autor; tooltip/aria-label expõem o nome completo).
- **Leitor:**
  - Tema inicial: **Original** (`#ffffff` / `#1d1d1f`), com os 7 temas do Apple Books (`Original`, `Quiet`, `Papel`, `Negrito`, `Calmo`, `Foco`, `Noite`).
  - Tipografia inicial: **New York** (fallback `Newsreader`, `Iowan Old Style`, `Georgia`), **20px**, entrelinha **Normal** (`1.7`).
  - Destaque do trecho atual: **Fundo** terracota suave (alternável para **Sublinhado** ou **Foco** no popover `Aa`).
  - Notas de direção de entonação: **Na margem** esquerda em telas `>= 1024px`, caindo automaticamente para texto discreto acima do parágrafo em telas menores (alternável para **Acima** ou **Ocultas** no popover `Aa`).
- **Player:**
  - **Mini flutuante** translúcido no rodapé (compartilhado entre biblioteca e leitor), que abre a folha completa (`PlayerSheet`) com capa, progresso, velocidade, voz, timer e modo dos botões da tela bloqueada.

## Lista de proibições — anti-"AI slop" (Fase 3)

Não introduza nenhum dos padrões abaixo:

- Gradientes roxos/violetas, texto com brilho, pontos ou ícones pulsando e texturas decorativas pontilhadas (`body::before`).
- Hero de marketing ou fileiras de 3 cards de feature dentro de telas de uso do aplicativo.
- Títulos pequenos em caixa alta espaçada (`uppercase tracking-wider`) acima de seções, listas ou grupos de formulário.
- Ícone `Sparkles` como sinônimo de IA em qualquer lugar do código.
- Spam de ícones decorativos em botões de texto, labels de formulário ou capas de livro. Use ícones apenas quando substituem texto ou reforçam uma ação clara (voltar, capítulos, play/pause, avançar/voltar trecho, `+`, `...`, fechar).
- Jargão técnico exposto na interface principal (`"Gemini / Ollama"`, `"Edge Neural (Grátis)"`, `"Texto Literário Demonstrativo"`). Nomes de provedores e modelos vivem apenas dentro da tela de configurações (`Vozes e narração`).
- Dashboards falsos, paredões de texto explicativo ou nomes fictícios batidos.
- Estilos inline (`style={{ ... }}`) para layout ou cores fixas; use tokens CSS em `:root` e classes Tailwind/shadcn.

## Acabamento e acessibilidade

- **`tabular-nums`** em todos os contadores (`3 de 11`), porcentagens, tempo restante, velocidade (`1,0×`) e tamanho da fonte (`20 px`).
- **Foco visível** (`:focus-visible` com anel `2px` terracota e `offset 2px`) em todo controle interativo.
- **Raios concêntricos** em contêineres aninhados (ex.: `rounded-3xl` → `rounded-2xl` → `rounded-xl` → `rounded-lg`).
- **Elementos semânticos reais:** `<button type="button">` para trechos clicáveis do leitor e qualquer ação — nunca `<div role="button">`.
- **Hover honesto:** apenas superfícies realmente clicáveis reagem ou se elevam no hover.
- **Sombras compatíveis com o tema:** não use `rgba()` colorido de modo claro em elementos que aparecem em temas escuros.
- **Portais e variáveis CSS:** todos os tokens de cor/tema ficam em `document.documentElement` (`:root`) para que dialogs, popovers, sheets e menus Radix herdem o tema ativo.
- **Capas tipográficas (`container-type: inline-size`):** nunca use `cqw` no `padding` do próprio contêiner — use `%` no padding do contêiner e `cqw` apenas nos filhos internos.
- **Movimento reduzido:** respeite `@media (prefers-reduced-motion: reduce)`.

## Checklist de QA no navegador (Fase 4)

Antes de encerrar mudanças relevantes de UI:

1. **Desktop (1280×800):**
   - Biblioteca inicial (Estante, Clara, Terracota, sem título sob a capa, Continuar, menu da conta, menu `...` e diálogo de detalhes).
   - Leitor (`Original`, `New York` 20px, notas na margem sem colisão, destaque terracota, mini-player flutuante).
   - Popover `Aa` alternando para tema `Noite` (verificar contraste no texto, popover e mini-player).
   - Gaveta de capítulos opaca (direção e abertura do modal de exportação).
   - `PlayerSheet` completo opaco, sem corte vertical/horizontal.
   - Modal `Vozes e narração` com contraste e fechamento por `Escape`.
2. **Mobile (375×812):**
   - Estante em 3 colunas com títulos legíveis em todas as capas e sem scroll horizontal (`scrollWidth <= clientWidth`).
   - Contador do mini-player sempre visível mesmo com títulos longos.
   - Leitor com notas de direção acima do parágrafo, `Aa` e `Capítulos` cabendo na viewport, `PlayerSheet` sem corte.
3. **Console:** zero erros de JavaScript e zero avisos críticos de rede/404.
