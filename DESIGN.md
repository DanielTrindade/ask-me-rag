# Portfólio de Daniel Trindade

O perfil ocupa a coluna azul-marinho à esquerda e a conversa ocupa a superfície de leitura à direita. A animação em SVG representa a leitura de links do MyTinyURL. A API consulta o Redis e acessa uma partição do PostgreSQL quando o link não está em cache. O controle pausa e retoma o fluxo. Com movimento reduzido, o diagrama permanece estático. Nome, função e links permanecem em HTML.

## Sistema visual

O tema global em lib/theme.ts define cores e fontes para todas as rotas. O chat referencia esses tokens em app/portfolio.css. Após editar o tema, execute `npm run theme:build`. A paleta reúne branco gelo, azul-marinho, cinza frio e azul cobalto. A ação selecionada usa preenchimento sólido e o símbolo de camadas acompanha a voz do assistente. O modo escuro segue o sistema.

Space Grotesk identifica o nome e a pergunta de abertura. O sobrenome usa azul claro sobre fundo escuro. DM Sans atende controles, perguntas e texto de leitura. O conteúdo da conversa tem até 680 px de largura em telas grandes.

## Interação

Selecionar um dos três assuntos troca as perguntas sem enviar mensagens. Uma pergunta inicia a conversa. O campo aceita Enter para enviar e Shift+Enter para quebrar a linha. Durante a geração, a ação de envio vira um botão de interrupção.

No celular, o perfil vira uma faixa ilustrada e se compacta após a primeira pergunta. O histórico tem rolagem independente. O seletor de idioma e os links continuam acessíveis. A preferência de movimento reduzido desativa a entrada das perguntas e o movimento do indicador de resposta.

## Marca e navegação

O monograma DT inclina as duas iniciais sobre uma base cobalto. A marca usa branco para o D e azul claro para o T. O SVG embutido permite que a preparação mostre a marca antes de baixar imagens. A versão independente fica em public/logo.svg.

Preparação, erros e página 404 usam a mesma superfície azul-marinho do perfil. A linha de carregamento é indeterminada e permanece estática com movimento reduzido. Login, documentos e observabilidade compartilham a navegação administrativa. No celular, os links de seção ocupam a segunda linha.
