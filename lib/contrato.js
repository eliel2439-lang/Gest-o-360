// Contrato do cliente: tres modelos fixos (site e Google, so site, so Google) montados com a venda e o formulario.
// O texto foi aprovado pelo dono em 01/01/2027. Mudou aqui, muda nos modelos que usam a clausula.
const so = s => String(s || '').replace(/\D/g, '');
export function cpfValido(v) {
  const d = so(v); if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === +d[9] && dv(10) === +d[10];
}
export function cnpjValido(v) {
  const d = so(v); if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const dv = n => { const p = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; const r = p.reduce((s, x, i) => s + x * +d[i], 0) % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === +d[12] && dv(13) === +d[13];
}
export const fmtCPF = v => so(v).replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
export const fmtCNPJ = v => so(v).replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
export const reais = n => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const U = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const D = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const C = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
function ate999(n) { if (n === 100) return 'cem'; const p = []; if (n >= 100) p.push(C[Math.floor(n / 100)]); const r = n % 100; if (r >= 20) { p.push(D[Math.floor(r / 10)] + (r % 10 ? ' e ' + U[r % 10] : '')); } else if (r) p.push(U[r]); return p.join(' e '); }
export function extenso(v) {
  const c = Math.round(Number(v) * 100), i = Math.floor(c / 100), ce = c % 100, mil = Math.floor(i / 1000), r = i % 1000, p = [];
  if (mil) p.push(mil === 1 ? 'mil' : ate999(mil) + ' mil');
  if (r) p.push(ate999(r));
  let t = p.join(mil && r && (r < 100 || r % 100 === 0) ? ' e ' : mil && r ? ' ' : '');
  t = i ? t + (i === 1 ? ' real' : ' reais') : '';
  if (ce) t += (t ? ' e ' : '') + ate999(ce) + (ce === 1 ? ' centavo' : ' centavos');
  return t || 'zero real';
}
const SITE = [['Estrutura', 'Site com as páginas Página Inicial, Quem Somos, Áreas de Atuação, Escritório e Contato, além de outras páginas que o contratante solicitar.'],
  ['Artigos', 'Blog com 10 a 15 artigos sobre a área de atuação do contratante, escritos para este site.'],
  ['Conteúdo', 'Textos criados com base nas informações do formulário. Não são usados números, prêmios ou dados que o contratante não informou.'],
  ['Identidade visual', 'Imagens e artes com a logo, as cores e a identidade visual do contratante.'],
  ['Design', 'Layout próprio, com efeitos visuais e animações, adaptado para celular, tablet e computador.'],
  ['Acessibilidade', 'Textos legíveis, contraste adequado, descrição das imagens e navegação por teclado.'],
  ['Otimização para buscas (SEO)', 'Título e descrição próprios em cada página, um título principal por página, palavras que as pessoas da região buscam na área de atuação do contratante, informações que ajudam o Google a entender o site, imagem e texto próprios para quando o site é compartilhado e mapa do site.'],
  ['Cadastro nos buscadores', 'Cadastro do site no Google Search Console, a ferramenta do Google para acompanhar o site nas buscas, com envio do mapa do site e pedido para o Google incluir as páginas principais, e envio dos endereços ao Bing.'],
  ['Medição de acessos', 'Instalação do Google Analytics, que conta as visitas do site, com aviso de cookies e contagem dos cliques no WhatsApp e no telefone. O contratante recebe o link de um painel para acompanhar quantas pessoas visitaram o site, de onde vieram e quantas clicaram para falar com ele.'],
  ['Contato', 'Botões de WhatsApp com mensagem pronta em cada página, telefone, e-mail e links para as redes sociais.'],
  ['Segurança', 'Site publicado com certificado de segurança SSL (https).'],
  ['Desempenho', 'Site testado na ferramenta PageSpeed do Google, no celular e no computador.'],
  ['Publicação', 'Configuração do domínio e publicação do site, com cópia de segurança dos arquivos guardada pelo contratado.'],
  ['Entrega', 'Relatório de finalização em PDF com o que foi feito e vídeo de apresentação do site.'],
  ['Advocacia', 'Quando o contratante for advogado ou escritório de advocacia, o conteúdo segue as regras de publicidade da OAB (Provimento 205/2021).']];
const GOOGLE = [['Diagnóstico', 'Análise do perfil atual, verificação de perfil duplicado e registro de como o perfil estava antes do serviço.'],
  ['Informações do perfil', 'Revisão do nome, da categoria principal e das categorias adicionais, descrição da empresa com as palavras-chave da área de atuação, telefone, WhatsApp, horário de funcionamento e demais dados do perfil.'],
  ['Área de atendimento', 'Cadastro das cidades e dos bairros atendidos pelo contratante.'],
  ['Serviços', 'Cadastro de 20 serviços em cada categoria do perfil, todos com descrição.'],
  ['Produtos', 'Cadastro dos principais serviços como produtos, cada um com arte própria (foto ligada ao serviço, nome do serviço e logo do contratante) e botão para o WhatsApp.'],
  ['Cardápio', 'Para restaurantes e negócios de alimentação, cadastro do cardápio com foto, nome e descrição de cada item.'],
  ['Fotos', 'Envio de 20 a 30 fotos do contratante ao perfil, além das artes dos serviços.'],
  ['Postagens', '10 postagens publicadas no perfil e mais 30 postagens programadas, uma por dia, para os 30 dias seguintes.'],
  ['Avaliações', 'Resposta a todas as avaliações existentes, link direto de avaliação, QR code, arte da placa de avaliação e mensagem pronta para o contratante pedir avaliações aos clientes.'],
  ['Ligação com o site', 'Quando o contratante tiver site, o endereço é colocado no perfil.'],
  ['Relatório de concorrência', 'Análise da posição do perfil na região, em um raio de 4 km, para a palavra-chave principal do contratante, comparada com os concorrentes.'],
  ['Entrega', 'Relatório de finalização com tudo o que foi feito e vídeos explicando o perfil e as alterações.'],
  ['Acesso', 'Para a execução, o contratante adiciona o contratado como gerente do perfil. O perfil continua sendo do contratante.'],
  ['Análise do Google', 'Alterações feitas no perfil podem passar por análise do Google, que decide o que aprova e em quanto tempo.']];
// service do projeto -> o que entra no contrato
export const pacoteDe = service => ({ site: { site: true }, site_ig: { site: true }, both: { site: true, google: true }, todos: { site: true, google: true }, google: { google: true } })[service || 'site'] || null;
const brData = iso => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);
// Forma de pagamento do projeto -> {meio:'pix'|'cartao'|'', parcelas, antes, data, datas}. Vem do que foi lancado na venda.
export function pgDoProjeto(p, vencs = []) {
  const pay = String(p.payment || 'entrega'), n = pay === 'pix2' ? 2 : Math.min(24, Number(pay.match(/^Pix em (\d+)x$/)?.[1]) || 1);
  if (pay === 'cartao') return { meio: 'cartao', parcelas: Math.min(12, Math.max(0, Math.round(Number(p.cardX) || 0))) };
  if (pay === 'avista') return { meio: 'pix', parcelas: 1, antes: true, data: p.payDate || vencs[0] || '' };
  if (n > 1) return { meio: 'pix', parcelas: n, datas: p.payDate ? vencs.slice(0, n) : [] };
  return { meio: '', parcelas: 1, data: p.payDate || '' };
}
const lista = l => (l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l.at(-1) : l[0] || '');
// Frase do contrato. '' quando falta dado (o robo pergunta, nunca inventa).
export function frasePagamento(pg, valor, entrega) {
  if (!pg) return '';
  const juros = ' Os juros do parcelamento são da operadora do cartão e ficam por conta do contratante.';
  if (pg.meio === 'cartao') return 'cartão de crédito, ' + (pg.parcelas > 1 ? `em ${pg.parcelas} parcelas.` + juros : pg.parcelas === 1 ? 'em 1 parcela.' : 'em até 12 parcelas.' + juros);
  const n = pg.parcelas || 1;
  if (n > 1) {
    const parc = reais(Math.round(valor / n * 100) / 100);
    if (pg.datas?.length >= n) return `Pix em ${n} parcelas de R$ ${parc}, com vencimento em ${lista(pg.datas.slice(0, n).map(brData))}.`;
    return `Pix em ${n} parcelas de R$ ${parc}, a primeira na entrega ${entrega} e ${n === 2 ? 'a segunda 30 dias depois' : 'as demais a cada 30 dias'}.`;
  }
  if (pg.antes) return pg.data ? `Pix à vista, em parcela única, em ${brData(pg.data)}.` : 'Pix à vista, em parcela única, antes do início do serviço.';
  if (pg.meio === 'pix') return pg.data ? `Pix à vista, em parcela única, em ${brData(pg.data)}.` : `Pix à vista, em parcela única, na entrega ${entrega}.`;
  return pg.data ? `parcela única, em ${brData(pg.data)}, por Pix ou no cartão de crédito.` : `parcela única, na entrega ${entrega}, por Pix ou no cartão de crédito.`;
}
// Vale "so depois da entrega" quando nao ha data combinada, pagamento antecipado nem cartao.
export const aposEntrega = pg => pg.meio !== 'cartao' && !pg.antes && !pg.data && !(pg.datas?.length);
// O que o contrato precisa e ainda falta: o robo pergunta, nunca inventa.
export function faltaContrato({ service, valor, cli, contratado }) {
  const f = [], pac = pacoteDe(service);
  if (!pac) f.push('servico'); if (!(Number(valor) > 0)) f.push('valor');
  if (cli) {
    if (!cli.nome) f.push('nome'); if (!(cli.pj ? cnpjValido(cli.doc) : cpfValido(cli.doc))) f.push('documento');
    if (!cli.endereco) f.push('endereco'); if (!/^\S+@\S+\.\S+$/.test(cli.email || '')) f.push('email'); if (cli.pj && !cli.assina) f.push('assina');
  }
  if (contratado && !cpfValido(contratado.cpf)) f.push('cpf_contratado');
  return f;
}
// Devolve o contrato em blocos: {t:'titulo'|'sub'|'h'|'p'|'b'|'assina', x:texto}. O PDF e o texto corrido saem daqui.
export function montaContrato({ service, valor, pg, prazo = 6, cli, contratado, hoje }) {
  const pac = pacoteDe(service), site = !!pac.site, google = !!pac.google, B = []; let n = 0;
  const h = x => { n++; B.push({ t: 'h', x: `CLÁUSULA ${n} – ${x}` }); }, p = x => B.push({ t: 'p', x: x.replace(/#/g, n) }), b = x => B.push({ t: 'b', x });
  const partes = [site && 'criação do site', google && 'atualização do Perfil da Empresa no Google'].filter(Boolean), serv = partes.join(' e ');
  const oque = site && google ? 'do site e do perfil no Google' : site ? 'do site' : 'do perfil no Google', entrega = site ? 'do site finalizado' : 'do perfil atualizado';
  B.push({ t: 'titulo', x: 'CONTRATO DE PRESTAÇÃO DE SERVIÇOS' }, { t: 'sub', x: serv[0].toUpperCase() + serv.slice(1) });
  B.push({ t: 'p', x: `**CONTRATADO:** ${contratado.nome.toUpperCase()}, inscrito no CPF sob o nº ${fmtCPF(contratado.cpf)}, com endereço na ${contratado.endereco}, responsável pela ES Soluções Digitais.` });
  B.push({ t: 'p', x: `**CONTRATANTE:** ${cli.nome.toUpperCase()}, ${cli.pj ? 'inscrita no CNPJ sob o nº ' + fmtCNPJ(cli.doc) : 'inscrito(a) no CPF sob o nº ' + fmtCPF(cli.doc)}, com endereço em ${cli.endereco}${cli.fone ? ', telefone ' + cli.fone : ''}, e-mail ${cli.email}${cli.pj ? ', neste ato representada por ' + cli.assina : ''}.` });
  h('DO OBJETO');
  p(`#.1. Este contrato tem por objeto a prestação ${partes.length > 1 ? 'dos seguintes serviços' : 'do seguinte serviço'} pelo contratado: ${serv}.`);
  p('#.2. Serviços que não constam na cláusula #.1 não fazem parte deste contrato.');
  if (site) { h('DA CRIAÇÃO DO SITE'); SITE.forEach(([t, x], i) => p(`**#.${i + 1}. ${t}.** ${x}`)); }
  if (google) { h('DA ATUALIZAÇÃO DO PERFIL DA EMPRESA NO GOOGLE'); GOOGLE.forEach(([t, x], i) => p(`**#.${i + 1}. ${t}.** ${x}`)); }
  h('DO PRAZO E DA APROVAÇÃO');
  p(`#.1. O prazo para finalização ${oque} é de ${prazo} (${extenso(prazo).replace(/ rea(l|is)$/, '')}) dias, contados do envio do formulário preenchido pelo contratante.`);
  p('#.2. O prazo pode se estender pelo tempo que o contratante levar para enviar informações e materiais ou para conferir e aprovar o trabalho.');
  p('#.3. Finalizado o serviço, o contratado envia o trabalho para conferência. Os ajustes pedidos nessa conferência estão incluídos.');
  if (site) p('#.4. O site é publicado no domínio após a assinatura deste contrato.');
  h('DO VALOR E DA FORMA DE PAGAMENTO'); const npag = n;
  p(`#.1. O valor total ${partes.map(x => (x.startsWith('c') ? 'da ' : 'da ') + x).join(' e ')} é de R$ ${reais(valor)} (${extenso(valor)}).`);
  let k = 1; const ap = aposEntrega(pg);
  if (ap) p(`#.${++k}. O pagamento é devido somente após a finalização e a entrega dos serviços. Nenhum valor é cobrado antes da entrega.`);
  p(`#.${++k}. Forma de pagamento combinada: ${frasePagamento(pg, valor, entrega)}`);
  if (pg.meio === 'pix') p(`#.${++k}. Se o contratante preferir pagar no cartão de crédito, o valor pode ser parcelado em até 12 vezes. Os juros do parcelamento são da operadora do cartão e ficam por conta do contratante.`);
  if (site) {
    h('DO DOMÍNIO, DA HOSPEDAGEM E DA MANUTENÇÃO');
    p('**#.1. Domínio.** O primeiro ano do domínio é gratuito para o contratante. A partir do segundo ano, a renovação custa cerca de R$ 40,00 por ano e é paga pelo contratante diretamente ao Registro.br.');
    p('**#.2. Hospedagem.** A hospedagem do site é gratuita, sem cobrança mensal. Se o contratante preferir uma hospedagem paga, o custo é dele e a contratação é feita na conta dele. A indicada é a Hostinger, no plano de R$ 287,00 por 48 meses.');
    p('**#.3. Manutenção.** Após a finalização, alterações pontuais, como telefone, endereço, e-mail, fotos e serviços, são feitas sem custo. Refazer o site, como troca de layout ou de cores, é cobrado à parte.');
  }
  h('DAS OBRIGAÇÕES'); p('**Do contratante:**');
  ['Fornecer informações verdadeiras e atualizadas;', 'Enviar logo, fotos, textos e demais materiais pedidos;', 'Conferir e aprovar o trabalho;', `Pagar o valor combinado na forma da cláusula ${npag};`, 'Manter a comunicação ativa.'].forEach(b);
  p('**Do contratado:**');
  ['Executar os serviços descritos neste contrato;', 'Manter sigilo sobre informações e documentos do contratante;', 'Usar os dados do contratante apenas para a execução deste contrato;', 'Orientar o contratante durante o processo.'].forEach(b);
  h('DAS CONDIÇÕES GERAIS');
  p(`**#.1. Sem garantia de posição.** A otimização melhora a estrutura e o conteúdo ${oque}. A posição nas buscas e a quantidade de clientes dependem da concorrência e de outros fatores, por isso não há garantia de posição nem de resultado.`);
  if (site) p('**#.2. Propriedade.** Pago o valor total, o site e o seu conteúdo são do contratante. O domínio fica registrado em nome do contratante, se ele quiser.');
  p(`**#.${site ? 3 : 2}. Assinatura eletrônica.** As partes aceitam a assinatura eletrônica deste contrato como válida.`);
  const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  B.push({ t: 'data', x: `Guarulhos, ${+hoje.slice(8, 10)} de ${MES[+hoje.slice(5, 7) - 1]} de ${hoje.slice(0, 4)}.` });
  B.push({ t: 'assina', x: `**Contratante:** ${cli.pj ? cli.assina + ', por ' + cli.nome : cli.nome} – ${cli.pj ? 'CNPJ ' + fmtCNPJ(cli.doc) : 'CPF ' + fmtCPF(cli.doc)}` }, { t: 'assina', x: `**Contratado:** ${contratado.nome} – CPF ${fmtCPF(contratado.cpf)}` });
  return B;
}
export const modeloDe = service => { const p = pacoteDe(service); return !p ? '' : p.site && p.google ? 'Site e Google' : p.site ? 'Só Site' : 'Só Google'; };
