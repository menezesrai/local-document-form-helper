# Local Document Form Helper

Fiz essa extensão porque eu tinha que cadastrar a mesma pessoa em mais de um sistema. A ficha já vinha com os dados, mas eu ainda precisava abrir o PDF, procurar cada informação e digitar tudo de novo.

No começo ela só funcionava com aquela ficha e com um formulário específico. Agora dá para escolher de onde vem cada dado e em qual campo do site ele entra. Dá inclusive para pegar o nome de um PDF e o e-mail de uma planilha no mesmo cadastro.

## Como testar

Eu deixei um formulário e dois arquivos de exemplo na pasta `demo`. Para rodar, use o Node 24 com npm.

```sh
npm ci
npm run build
npm run demo
```

1. Abra `chrome://extensions`, ative o modo do desenvolvedor e clique em **Carregar sem compactação**.
2. Selecione a pasta `dist` que o build criou.
3. Abra [o formulário de exemplo](http://127.0.0.1:4177/) e clique no ícone da extensão nessa aba.
4. Clique em **Usar site atual** e escolha `demo/sample-registration.pdf`.
5. Em **Usar outro arquivo junto**, selecione `demo/sample-contact.txt`.
6. Clique em **Usar campos do exemplo**, confira os valores e clique em **Preencher**.

Para testar a configuração manual, pule o último passo. Clique em **Adicionar campo**, escolha `Employee`, clique em **Selecionar campo no site** e depois em **Full name** no formulário. Faça o mesmo com `Email`. Em **Revisar preenchimento** dá para corrigir os valores antes de passar os dados para o site.

## E no formulário que eu uso?

Abra o site em uma aba HTTPS e clique no ícone da extensão. Se o cadastro só aparece depois de clicar em um botão como “Novo”, selecione esse botão primeiro. Clique em **Abrir formulário** para conseguir apontar os campos. Na próxima vez, se o formulário estiver fechado, a extensão tenta abrir e espera os campos aparecerem.

Em planilhas, confira a aba, a linha com os títulos e o registro. Pode trocar a ordem das colunas. A extensão procura pelo título. Se você trocar “E-mail” por “Contato”, por exemplo, vai precisar escolher a origem de novo.

Se for usar o mesmo formulário outras vezes, abra **Perfis salvos**, crie uma senha e use **Salvar configuração**. Na próxima vez é só desbloquear, escolher o perfil e carregar os arquivos. Se estiver usando dois arquivos, confira qual deles vai em cada posição e se os dados são da mesma pessoa.

## Algumas coisas que vale saber

- O PDF precisa ter texto. A extensão lê campos de formulário e procura pares como `Nome: Ana`. Se o texto vier solto, dá para escolher uma linha e ajustar o valor na revisão. Linhas avulsas e títulos repetidos só valem para aquele preenchimento.
- Aceita XLSX, CSV, TSV e TXT também. O limite é de 15 MB por arquivo. No Excel, fórmulas dependem do resultado que ficou salvo na planilha.
- Funciona com campos comuns de texto, data, número e listas simples. Não testei todos os sites. Formulários dentro de iframes, campos de senha e componentes que imitam uma lista ficam de fora.
- Se um campo já tiver outro valor, a extensão pede para conferir. Ela não clica em salvar nem envia o formulário. O site já consegue ler os dados assim que entram nos campos.

Os arquivos são lidos no navegador. O perfil fica criptografado nele e guarda o site, os nomes dos campos e as associações. Não salva os arquivos nem os valores preenchidos. Evite colocar dados pessoais nos títulos das colunas e no nome do perfil. Não tem recuperação de senha.

**Encerrar** limpa o painel e bloqueia os perfis. Depois de 10 minutos sem uso isso acontece sozinho. O que já foi preenchido continua no site.

## Testes

`npm test` roda os testes de leitura dos arquivos e dos perfis. Para testar o preenchimento no Chromium também, rode uma vez `npx playwright-core install chromium` e depois `npm run test:browser`. O teste usa um perfil temporário e um formulário local.
