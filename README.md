# Painel Direct

Painel pessoal da Isabella Fortunato para criar e acompanhar respostas automáticas do Instagram e do TikTok. O Zernio executa as automações; este painel só cria, edita, liga e desliga.

| Parte | O que faz |
|---|---|
| site/ | Única pasta publicada: tela, visual, ícones e fonte |
| netlify/functions/api.mjs | Servidor que guarda a chave do Zernio e só atende a dona |
| netlify/lib/ | Conferência do login e validação do formulário |
| testes/ | Testes do servidor com dados simulados (`npm test`) |

| Variável no Netlify | Conteúdo |
|---|---|
| ZERNIO_API_KEY | Chave do Zernio, secreta |
| PAINEL_DONA_UID | UID do usuário dela no Firebase Authentication |

A API v1 do Zernio (`/comment-automations`) deixa de receber atualizações em 07/03/2027. A v2 usa outro formato (`/v2/automations`).
A fonte Archivo Narrow usa a licença SIL OFL 1.1 (site/fontes/LICENCA.txt).
