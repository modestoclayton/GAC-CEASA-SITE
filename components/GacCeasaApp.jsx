import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  LayoutGrid,
  PlusCircle,
  Package,
  Wallet,
  ShoppingBasket,
  ArrowDownCircle,
  ArrowUpCircle,
  HandCoins,
  Landmark,
  AlertTriangle,
  Search,
  X,
  Check,
  ChevronRight,
  Loader2,
  Truck,
  ClipboardCheck,
  Users,
  Shield,
  Trash2,
  TrendingUp,
  TrendingDown,
  ShoppingCart,
  Menu,
  Calendar,
  Newspaper,
} from "lucide-react";

/* ---------------------------------------------------------------------- */
/* Design tokens — dark modern identity, same green/amber palette         */
/* ---------------------------------------------------------------------- */
const C = {
  canvas: "#060B11",      // Preto azulado profundo oficial do fundo da logo
  canvasGlow: "#0F1922",  // Tom intermediário estilo neon para destaques
  card: "#0F1922",        // Fundo dos blocos internos (base da logo)
  cardAlt: "#16222F",     // Variação de card ligeiramente mais clara
  ink: "#E2E8F0",         // Prata/Cinza claro oficial da letra 'A' para textos principais
  inkSoft: "#94A3B8",     // Cinza suave para descrições secundárias
  green900: "#041C06",    // Verde escuro para fundos muito profundos
  green800: "#09330D",    // Verde folha fechado
  green700: "#3D7A00",    // Verde intermediário
  green600: "#66CC00",    // Verde limão vivo oficial da letra 'C' e detalhes
  amber500: "#E0A526",    // Mantido original
  amber600: "#C48A16",    // Mantido original
  amberSoft: "#3A2E12",   // Mantido original
  rust: "#E0632E",        // Mantido original
  rustSoft: "#3A1C12",    // Mantido original
  twine: "#1E293B",       // Divisores neutros modernos
  line: "#1F2937",        // Linhas de grade e bordas sutis
  blue600: "#0076FF",     // Azul vibrante oficial da letra 'G' para a seção de clientes
};


const displayFont =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif";
const monoFont =
  "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Courier New', monospace";

/* ---------------------------------------------------------------------- */
/* Helpers                                                                 */
/* ---------------------------------------------------------------------- */
const uid = () => Math.random().toString(36).slice(2, 10);
// Data de hoje no fuso local (Brasília). Antes usava UTC, e depois das 21h já virava o dia seguinte.
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// Compra que pertence ao dia escolhido. Hoje também inclui as compras de dias anteriores que ainda não foram
// finalizadas (ex.: pedido de sábado pra segunda): elas seguem na lista do dia até a finalização.
const compraNoDiaOuPendente = (c, dia, diasFinalizados = []) =>
  c.data === dia ||
  (dia === todayISO() &&
    c.clienteDestino !== "ESTOQUE" &&
    !c.cancelada &&
    !c.fechadaEm && // compra já fechada num fechamento nunca volta como pendente
    c.data < dia &&
    !diasFinalizados.includes(c.data));
const fmtMoney = (n) =>
  (Number(n) || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const fmtDate = (iso) => {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
};

const PRAZO_VENCIMENTO_DIAS = 35;

// A "equipe" (compradoresVendedores) guarda nome + função + as empresas que atende
// (só relevante pra Conferente/Entregador — uma mesma pessoa pode atender várias
// empresas diferentes). Entradas antigas eram só texto puro (nome do gestor
// autorizado) ou tinham um "clienteId" único — aqui a gente trata os 3 formatos.
// Converte a quantidade digitada numa compra/venda pra "caixas equivalentes",
// usado nos totais (Dashboard, Requisição, Folha de Pedido, Vale). Produto
// vendido em CX ou UN já conta 1:1; produto vendido em KG divide pelo peso
// médio da caixa cadastrado nele (ex: 40kg de mamão / 20kg por caixa = 2 CX).
// Quantas caixas um item (compra/venda) representa. Produto vendido direto
// em caixa (CX): a própria quantidade já É a contagem de caixas. Produto
// vendido em KG ou UN: a caixa não tem peso/qtd fixa (varia caixa a caixa),
// então usa o número de caixas que a PESSOA digitou na hora do registro
// (item.quantidadeCaixas) — nunca um cálculo automático.
function caixasEquivalentes(item, produtos) {
  if (!item) return 0;
  const produto = (produtos || []).find((p) => p.nome === item.produto);
  if (!produto || produto.unidade === "CX") {
    return Number(item.quantidade) || 0;
  }
  return Number(item.quantidadeCaixas) || 0;
}

// Retorna a unidade real do produto (CX/KG/UN) pra usar como rótulo em vez
// de deixar "CX" fixo em todo lugar, independente do que o produto realmente é.
function unidadeDoProduto(nomeProduto, produtos) {
  return (produtos || []).find((p) => p.nome === nomeProduto)?.unidade || "CX";
}

// Confere se falta preencher a quantidade de caixas antes de salvar, pra
// produto que não é vendido direto em caixa (KG/UN). Sem isso preenchido,
// a soma de caixas pra carga fica sem informação nenhuma (zerada).
function avisoConversaoCaixa(nomeProduto, quantidadeCaixas, produtos) {
  const produto = (produtos || []).find((p) => p.nome === nomeProduto);
  if (!produto) {
    return `O produto "${nomeProduto}" não está cadastrado.`;
  }
  if (produto.unidade !== "CX" && !(Number(quantidadeCaixas) > 0)) {
    return `Informe quantas caixas deu essa quantidade de ${produto.unidade === "KG" ? "quilos" : "unidades"} — sem isso, o total de caixas pra carga fica sem contar esse item.`;
  }
  return null;
}

function normalizarEquipe(lista) {
  return (lista || []).map((item) => {
    if (typeof item === "string") {
      return { id: item, nome: item, funcao: "gestor", clientesIds: [] };
    }
    let clientesIds = item.clientesIds;
    if (!Array.isArray(clientesIds)) {
      clientesIds = item.clienteId ? [item.clienteId] : [];
    }
    return {
      id: item.id || item.nome,
      nome: item.nome || "",
      funcao: item.funcao || "gestor",
      clientesIds,
    };
  });
}

// Pagamento estornado (lançado por engano) não conta no saldo nem na quitação das compras.
const pagamentosValidos = (lista) => (lista || []).filter((p) => !p.estornado);

// Saldo do produtor = o que foi comprado − o que foi pago/descontado (sem os estornados).
function saldoDoProdutor(transacoes, produtorId) {
  const debito = transacoes.compras
    .filter((c) => c.produtorId === produtorId)
    .reduce((s, c) => s + Number(c.valorFinal ?? c.valorTotal), 0);
  const credito = pagamentosValidos(transacoes.pagamentos)
    .filter((p) => p.produtorId === produtorId)
    .reduce((s, p) => s + Number(p.valor), 0);
  return debito - credito;
}

// Calcula o status de cada débito (compra ou venda) contra os pagamentos/recebimentos
// já lançados, usando FIFO: o total pago vai quitando os débitos mais antigos primeiro.
// "ajuste" (desconto) conta igual pagamento pra fins de quitação, mas é sinalizado à parte.
function calcularStatusPagamentos(debitos, pagamentos, hojeISO) {
  const debitosOrdenados = [...debitos].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  const pagamentosOrdenados = [...pagamentos]
    .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))
    .map((p) => ({ ...p, restante: Number(p.valor) || 0 }));

  let idxPagamento = 0;
  const hoje = new Date(hojeISO + "T00:00:00");

  return debitosOrdenados.map((d) => {
    let faltaAlocar = Number(d.valor) || 0;
    let dataQuitacao = null;
    let tipoQuitacao = null; // "pagamento" | "ajuste" | "misto"

    while (faltaAlocar > 0.009 && idxPagamento < pagamentosOrdenados.length) {
      const pag = pagamentosOrdenados[idxPagamento];
      if (pag.restante <= 0.009) {
        idxPagamento++;
        continue;
      }
      const usar = Math.min(pag.restante, faltaAlocar);
      pag.restante -= usar;
      faltaAlocar -= usar;
      dataQuitacao = pag.data;
      tipoQuitacao = tipoQuitacao && tipoQuitacao !== (pag.tipo || "pagamento") ? "misto" : pag.tipo || "pagamento";
      if (pag.restante <= 0.009) idxPagamento++;
    }

    // Considera "pago" quando falta um resíduo mínimo (só erro de ponto
    // flutuante, tipo R$0,001) — agora que a tela mostra os centavos exatos,
    // não dá mais pra arredondar até R$0,49 como se estivesse quitado.
    const pago = faltaAlocar <= 0.009;
    const dataDebito = new Date(d.data + "T00:00:00");
    const diasDesde = Math.floor((hoje - dataDebito) / 86400000);
    let status;
    if (pago) status = "pago";
    else if (diasDesde > PRAZO_VENCIMENTO_DIAS) status = "vencido";
    else status = "a_vencer";

    return {
      ...d,
      pago,
      status,
      dataQuitacao,
      tipoQuitacao,
      diasDesde,
      diasParaVencer: PRAZO_VENCIMENTO_DIAS - diasDesde,
      saldoAberto: Math.max(faltaAlocar, 0),
    };
  });
}

// Produtor de comissão ("coletor") não vende direto — o que ele traz entra
// no estoque geral e é vendido junto com o de outros produtores do mesmo
// produto. Pra saber quanto de cada venda pertence a qual produtor, consome
// o estoque em ordem de chegada (PEPS/FIFO) por produto — a mesma ideia de
// "quem entrou primeiro sai primeiro" que calcularStatusPagamentos já usa
// pra quitação. Roda sobre TODO o histórico (a ordem de consumo do estoque
// não muda conforme fechamento de comissão de ninguém); o corte por período
// é aplicado depois, em calcularComissoesProdutores.
function calcularAtribuicoesVendas(transacoes, cadastros) {
  const porProduto = {};
  for (const c of transacoes.compras || []) {
    if (c.clienteDestino !== "ESTOQUE") continue; // só compra que abasteceu o estoque geral
    if (!porProduto[c.produto]) porProduto[c.produto] = { lotes: [], vendas: [] };
    porProduto[c.produto].lotes.push({
      data: c.data,
      produtorId: c.produtorId,
      quantidadeRestante: Number(c.quantidade) || 0,
    });
  }
  for (const v of transacoes.vendas || []) {
    if (!porProduto[v.produto]) porProduto[v.produto] = { lotes: [], vendas: [] };
    porProduto[v.produto].vendas.push(v);
  }

  const atribuicoes = []; // { vendaId, data, produto, produtorId, caixas, valor }

  for (const produto of Object.keys(porProduto)) {
    const grupo = porProduto[produto];
    const lotes = [...grupo.lotes].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
    const vendas = [...grupo.vendas].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
    let cursor = 0;

    for (const v of vendas) {
      const totalVenda = Number(v.quantidade) || 0;
      let restante = totalVenda;
      if (restante <= 0) continue;
      while (restante > 0.0001 && cursor < lotes.length) {
        const lote = lotes[cursor];
        if (lote.quantidadeRestante <= 0.0001) {
          cursor++;
          continue;
        }
        const consumido = Math.min(lote.quantidadeRestante, restante);
        const fracao = consumido / totalVenda;
        atribuicoes.push({
          vendaId: v.id,
          data: v.data,
          produto,
          produtorId: lote.produtorId,
          caixas: fracao * caixasEquivalentes(v, cadastros.produtos),
          valor: fracao * Number(v.valorFinal ?? v.valorTotal ?? 0),
        });
        lote.quantidadeRestante -= consumido;
        restante -= consumido;
        if (lote.quantidadeRestante <= 0.0001) cursor++;
      }
      // Se a venda for maior que tudo que já entrou de estoque, o excedente
      // fica sem lote/produtor (não deveria acontecer com estoque em dia).
    }
  }
  return atribuicoes;
}

// Custo de cada venda (quanto custou a mercadoria que saiu nela), pra saber
// o lucro. Mesma regra do estoque: o que entrou primeiro sai primeiro
// (PEPS/FIFO) por produto, usando as compras "Para Estoque" com o preço
// pago em cada uma. Uma venda só consome compras feitas até o dia dela.
//  - Lote de produtor de COMISSÃO entra sem valor: o custo dele é a % de
//    comissão em cima do valor vendido.
//  - Se faltar compra no estoque pra cobrir a venda, usa o último preço pago
//    nesse produto (em qualquer compra, até o dia da venda); se nunca houve
//    compra, usa o "Custo méd." do cadastro do produto. Se nem isso tiver,
//    a parte que sobrou fica "sem custo" e o relatório avisa.
// Retorna { [vendaId]: { custo, qtdSemCusto, datasCompra } } — datasCompra são
// os dias das compras de onde saiu a mercadoria (normalmente dias anteriores).
function calcularCustoVendas(transacoes, cadastros) {
  const produtos = cadastros.produtos || [];
  const produtores = cadastros.produtores || [];
  const porData = (a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0);

  const lotesPorProduto = {};
  const comprasPorProduto = {};
  for (const c of transacoes.compras || []) {
    const qtd = Number(c.quantidade) || 0;
    if (qtd <= 0) continue;
    const produtor = produtores.find((p) => p.id === c.produtorId);
    const ehComissao = produtor?.pagamento === "COMISSAO";
    const valor = Number(c.valorFinal ?? c.valorTotal) || 0;
    const custoUnit = valor / qtd;
    if (!comprasPorProduto[c.produto]) comprasPorProduto[c.produto] = [];
    if (!ehComissao) comprasPorProduto[c.produto].push({ data: c.data, custoUnit });
    if (c.clienteDestino !== "ESTOQUE") continue;
    if (!lotesPorProduto[c.produto]) lotesPorProduto[c.produto] = [];
    lotesPorProduto[c.produto].push({
      data: c.data,
      restante: qtd,
      custoUnit,
      comissaoPct: ehComissao ? Number(produtor.comissaoPercentual) || 0 : null,
    });
  }

  const ultimoPreco = (produto, ate) => {
    const lista = (comprasPorProduto[produto] || []).filter((c) => c.data <= ate).sort(porData);
    if (lista.length) return { custoUnit: lista[lista.length - 1].custoUnit, data: lista[lista.length - 1].data };
    const cad = Number(produtos.find((p) => p.nome === produto)?.custoMedio) || 0;
    return cad > 0 ? { custoUnit: cad, data: null } : null;
  };

  const vendasPorProduto = {};
  for (const v of transacoes.vendas || []) {
    if (!vendasPorProduto[v.produto]) vendasPorProduto[v.produto] = [];
    vendasPorProduto[v.produto].push(v);
  }

  const resultado = {};
  for (const produto of Object.keys(vendasPorProduto)) {
    const lotes = (lotesPorProduto[produto] || []).sort(porData);
    const vendas = [...vendasPorProduto[produto]].sort(porData);
    let cursor = 0;
    for (const v of vendas) {
      const qtdVenda = Number(v.quantidade) || 0;
      const valorVenda = Number(v.valorFinal ?? v.valorTotal) || 0;
      let restante = qtdVenda;
      let custo = 0;
      const datasCompra = new Set();
      while (restante > 0.0001 && cursor < lotes.length && lotes[cursor].data <= v.data) {
        const lote = lotes[cursor];
        const usado = Math.min(lote.restante, restante);
        datasCompra.add(lote.data);
        custo += lote.comissaoPct !== null
          ? (qtdVenda > 0 ? (usado / qtdVenda) * valorVenda * (lote.comissaoPct / 100) : 0)
          : usado * lote.custoUnit;
        lote.restante -= usado;
        restante -= usado;
        if (lote.restante <= 0.0001) cursor++;
      }
      let qtdSemCusto = 0;
      if (restante > 0.0001) {
        const preco = ultimoPreco(produto, v.data);
        if (preco !== null) {
          custo += restante * preco.custoUnit;
          if (preco.data) datasCompra.add(preco.data);
        } else qtdSemCusto = restante;
      }
      resultado[v.id] = { custo, qtdSemCusto, datasCompra: [...datasCompra] };
    }
  }
  return resultado;
}

// Lucro de um dia: vendas do dia × custo da mercadoria que saiu nelas.
function calcularLucroDoDia(transacoes, cadastros, data, custos) {
  const custoPorVenda = custos || calcularCustoVendas(transacoes, cadastros);
  const vendas = (transacoes.vendas || []).filter((v) => v.data === data);
  const linhas = vendas.map((v) => {
    const valor = Number(v.valorFinal ?? v.valorTotal) || 0;
    const info = custoPorVenda[v.id] || { custo: 0, qtdSemCusto: Number(v.quantidade) || 0, datasCompra: [] };
    return { venda: v, valor, custo: info.custo, lucro: valor - info.custo, semCusto: info.qtdSemCusto > 0.0001, datasCompra: info.datasCompra || [] };
  });
  const soma = (arr, k) => arr.reduce((s, l) => s + l[k], 0);
  const agrupar = (chave) => {
    const g = {};
    for (const l of linhas) {
      const k = chave(l.venda);
      if (!g[k]) g[k] = { chave: k, qtd: 0, caixas: 0, valor: 0, custo: 0, lucro: 0, semCusto: false, datasCompra: [] };
      g[k].qtd += Number(l.venda.quantidade) || 0;
      g[k].caixas += caixasEquivalentes(l.venda, cadastros.produtos);
      g[k].valor += l.valor;
      g[k].custo += l.custo;
      g[k].lucro += l.lucro;
      g[k].semCusto = g[k].semCusto || l.semCusto;
      g[k].datasCompra = [...new Set([...g[k].datasCompra, ...l.datasCompra])].sort();
    }
    return Object.values(g);
  };
  const totalVendido = soma(linhas, "valor");
  const totalCusto = soma(linhas, "custo");
  const lucroBruto = totalVendido - totalCusto;
  // Despesas lançadas no dia (aluguel, energia...) são descontadas do lucro do dia
  const despesasDoDia = (transacoes.despesas || [])
    .filter((d) => d.data === data)
    .reduce((s, d) => s + (Number(d.valor) || 0), 0);
  const lucro = lucroBruto - despesasDoDia;
  const comprasDoDia = (transacoes.compras || [])
    .filter((c) => c.data === data)
    .reduce((s, c) => s + (Number(c.valorFinal ?? c.valorTotal) || 0), 0);
  return {
    linhas,
    porProduto: agrupar((v) => v.produto).sort((a, b) => b.lucro - a.lucro),
    porCliente: agrupar((v) => v.clienteId),
    totalVendido,
    totalCusto,
    lucroBruto,
    despesasDoDia,
    lucro,
    margem: totalVendido > 0 ? (lucro / totalVendido) * 100 : 0,
    comprasDoDia,
    temSemCusto: linhas.some((l) => l.semCusto),
  };
}

// "compra de 05/11" ou "compras de 04/11 e 05/11" — de onde veio o custo.
function textoDatasCompra(datas, dataVenda) {
  if (!datas || !datas.length) return "";
  const f = (d) => (d === dataVenda ? "hoje" : `${d.slice(8, 10)}/${d.slice(5, 7)}`);
  const nomes = datas.map(f);
  const lista = nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
  return `${nomes.length === 1 ? "compra de" : "compras de"} ${lista}`;
}

const fmtPct = (n) => `${(Number(n) || 0).toFixed(1).replace(".", ",")}%`;

// Pra cada produtor de comissão: soma de caixas e valor vendido atribuído a
// ele desde o último fechamento (ou desde sempre, se nunca fechou), e a
// comissão calculada em cima disso. É essa soma "corrente" que aparece na
// tela de Comissões antes de fechar a semana/mês.
function calcularComissoesProdutores(transacoes, cadastros) {
  const atribuicoes = calcularAtribuicoesVendas(transacoes, cadastros);
  const fechadas = transacoes.comissoesFechadas || [];

  return cadastros.produtores
    .filter((p) => p.pagamento === "COMISSAO")
    .map((p) => {
      const fechamentosDele = fechadas
        .filter((f) => f.produtorId === p.id)
        .sort((a, b) => (a.dataFim < b.dataFim ? -1 : a.dataFim > b.dataFim ? 1 : 0));
      const ultimoFechamento = fechamentosDele[fechamentosDele.length - 1] || null;
      const desde = ultimoFechamento ? ultimoFechamento.dataFim : null;

      const atribuicoesDele = atribuicoes.filter(
        (a) => a.produtorId === p.id && (!desde || a.data > desde)
      );
      const porProduto = {};
      let totalCaixas = 0;
      let totalValor = 0;
      for (const a of atribuicoesDele) {
        if (!porProduto[a.produto]) porProduto[a.produto] = { caixas: 0, valor: 0 };
        porProduto[a.produto].caixas += a.caixas;
        porProduto[a.produto].valor += a.valor;
        totalCaixas += a.caixas;
        totalValor += a.valor;
      }
      const percentual = Number(p.comissaoPercentual) || 0;
      const comissao = totalValor * (percentual / 100);
      return {
        produtorId: p.id,
        nome: p.nome,
        percentual,
        desde,
        porProduto,
        totalCaixas,
        totalValor,
        comissao,
        historico: fechamentosDele.slice().reverse(),
      };
    });
}

const SEED_CADASTROS = {
  produtos: [
    {
      id: "p1",
      codigo: 1001,
      nome: "BATATA DOCE",
      unidade: "CX",
      custoMedio: 50,
      precoVenda: 65,
      estoqueMinimo: 500,
    },
  ],
  clientes: [
    {
      id: "c1",
      codigo: 3001,
      nome: "L.MOCCI",
      cidade: "PALOTINA PR",
      limiteCredito: 0,
      pagamento: "BOLETO",
    },
  ],
  produtores: [
    {
      id: "pr1",
      codigo: 2001,
      nome: "JOÃO",
      cidade: "LONDRINA PR",
      telefone: "44998942726",
      temCNPJ: true,
      temDescontoFundoRural: false,
      pagamento: "PIX",
      chavePix: "44998942726",
    },
  ],
  compradoresVendedores: [], // nomes autorizados a ter acesso completo (gestor)
  tiposDespesa: [], // tipos de despesa cadastrados (ex.: aluguel, energia) — usados no lançamento diário
};

const SEED_TRANSACOES = {
  compras: [
    {
      id: uid(),
      data: "2026-07-27",
      produtorId: "pr1",
      produto: "BATATA DOCE",
      quantidade: 500,
      valorUnit: 50,
      valorTotal: 25000,
      entregaConfirmada: false,
      quantidadeRecebida: null,
      divergencia: null,
    },
  ],
  vendas: [
    {
      id: uid(),
      data: "2026-07-27",
      clienteId: "c1",
      produto: "BATATA DOCE",
      quantidade: 250,
      precoUnit: 65,
      valorTotal: 16250,
      status: "Pendente",
      entrega: null,
    },
  ],
  recebimentos: [],
  pagamentos: [],
  perdas: [],
  despesas: [], // despesas lançadas por dia (descontadas do lucro do dia)
  diasFinalizados: [], // datas (YYYY-MM-DD) já finalizadas na Conferência — Finalizar não roda 2x no mesmo dia
  diasFinalizadosVendas: [], // datas (YYYY-MM-DD) já finalizadas nas Vendas — Finalizar vendas não roda 2x no mesmo dia
  comissoesFechadas: [], // fechamentos (semanais/mensais) de comissão já pagos, por produtor
  pedidosAumento: [], // solicitações de aumento de quantidade feitas pelo Distribuidor
  pedidosDistribuidor: [], // pedido do Distribuidor feito ANTES da compra (o que ele quer que compre pra ele)
};

const CAD_KEY = "gac-cadastros";
const TX_KEY = "gac-transacoes";
const PERFIL_KEY = "gac-perfil";
const SESSAO_EMPRESA_KEY = "gac-sessao-empresa";

/* ---------------------------------------------------------------------- */
/* Small UI atoms                                                         */
/* ---------------------------------------------------------------------- */
function CrateTag({ label, value, sub, tone = "amber", icon: Icon, onClick }) {
  const bg = tone === "amber" ? C.amber500 : tone === "rust" ? C.rust : C.green700;
  const fg = "#FFFFFF";
  return (
    <div
      onClick={onClick}
      className={"relative rounded-2xl p-3.5 overflow-hidden" + (onClick ? " cursor-pointer active:scale-[0.98] transition-transform" : "")}
      style={{
        background: bg,
        color: fg,
        boxShadow: "0 6px 18px rgba(0,0,0,0.28)",
      }}
    >
      {onClick && (
        <span className="absolute right-2.5 top-2 text-base font-bold opacity-80">›</span>
      )}
      {Icon && (
        <div
          className="flex items-center justify-center rounded-xl mb-2"
          style={{
            width: 30,
            height: 30,
            background: "rgba(255,255,255,0.18)",
          }}
        >
          <Icon size={16} strokeWidth={2.25} />
        </div>
      )}
      <div
        className="text-xs uppercase tracking-wide font-bold opacity-90 leading-tight"
        style={{ fontFamily: displayFont }}
      >
        {label}
      </div>
      <div
        className="text-lg font-bold leading-tight mt-0.5"
        style={{ fontFamily: monoFont }}
      >
        {value}
      </div>
      {sub && <div className="text-xs opacity-80 mt-0.5">{sub}</div>}
    </div>
  );
}

function Card({ children, className = "", ...rest }) {
  return (
    <div
      className={`rounded-2xl border p-4 ${className}`}
      style={{
        background: C.card,
        borderColor: C.line,
        boxShadow: "0 4px 16px rgba(0,0,0,0.25)",
      }}
      {...rest}
    >
      {children}
    </div>
  );
}

function SectionTitle({ children, icon: Icon }) {
  return (
    <div
      className="flex items-center gap-2 mb-2 mt-5 first:mt-0"
      style={{ color: C.ink }}
    >
      {Icon && <Icon size={16} style={{ color: C.amber500 }} />}
      <h2
        className="text-xs uppercase tracking-widest font-bold"
        style={{ fontFamily: displayFont }}
      >
        {children}
      </h2>
    </div>
  );
}

// Bloco de lista em cascata — fechada por padrão, mostrando só o título e a
// contagem. Toca pra abrir e ver os itens. Mesmo padrão já usado em
// "Entregues" (EntregasTab), agora reaproveitado em Alertas, Estoque e
// Conta Corrente pra essas listas não ficarem tomando a tela toda de cara.
function ListaCascata({ titulo, icon: Icon, count, total, aberto, onToggle, onAbrirLista, children, vazio }) {
  return (
    <div
      className={onAbrirLista ? undefined : "mb-2"}
      style={onAbrirLista ? { marginTop: 24, marginBottom: 14 } : undefined}
    >
      {onAbrirLista ? (
        <button
          onClick={onAbrirLista}
          className="w-full mb-1 py-2.5 px-3 rounded-xl flex items-center justify-between gap-2"
          style={{ background: C.green700, color: "#fff" }}
        >
          <span className="flex items-center gap-2 font-bold text-sm" style={{ fontFamily: displayFont }}>
            {Icon && <Icon size={16} />}
            {titulo} ({count})
          </span>
          <ChevronRight size={18} />
        </button>
      ) : (
        <button
          onClick={onToggle}
          className="w-full flex items-center justify-between px-1 py-2"
        >
          <div className="flex items-center gap-2">
            {Icon && <Icon size={16} style={{ color: C.green700 }} />}
            <span className="font-bold text-sm" style={{ fontFamily: displayFont, color: C.green700 }}>
              {titulo} ({count})
            </span>
          </div>
          <ChevronRight
            size={18}
            style={{
              color: C.inkSoft,
              transform: aberto ? "rotate(90deg)" : "rotate(0deg)",
              transition: "transform 0.15s",
            }}
          />
        </button>
      )}
      {aberto && (
        <div className="flex flex-col gap-2 mt-1">
          {(total ?? count) === 0 ? (
            <Card>
              <p className="text-sm" style={{ color: C.inkSoft }}>{vazio}</p>
            </Card>
          ) : (
            children
          )}
        </div>
      )}
    </div>
  );
}

function Badge({ children, tone = "ok" }) {
  const color =
    tone === "ok" ? "#6FCF97" : tone === "warn" ? C.amber500 : C.rust;
  return (
    <span
      className="inline-block px-2 py-0.5 rounded-full text-xs font-bold whitespace-nowrap uppercase"
      style={{
        color,
        border: `1.5px solid ${color}`,
        letterSpacing: 0.4,
        fontFamily: displayFont,
        fontWeight: 800,
      }}
    >
      {children}
    </span>
  );
}

function Field({ label, children }) {
  return (
    <label className="block mb-3">
      <span
        className="block text-xs uppercase tracking-wide font-bold mb-1"
        style={{ color: C.inkSoft }}
      >
        {label}
      </span>
      {children}
    </label>
  );
}

const inputStyle = {
  width: "100%",
  background: C.cardAlt,
  border: `1px solid ${C.line}`,
  borderRadius: 12,
  padding: "10px 12px",
  fontSize: 15,
  color: C.ink,
  outline: "none",
};

function TextInput(props) {
  return <input {...props} style={{ ...inputStyle, ...(props.style || {}) }} />;
}
function Select(props) {
  return (
    <select {...props} style={{ ...inputStyle, ...(props.style || {}) }}>
      {props.children}
    </select>
  );
}

// Campo de escolha com busca: digita parte do nome e a lista se filtra.
function SelectBusca({ itens, value, onChange, placeholder = "Digite a letra ou o nome…" }) {
  const [aberto, setAberto] = useState(false);
  const [termo, setTermo] = useState("");
  const sel = itens.find((i) => i.id === value);
  const t = termo.trim().toLowerCase();
  // ao tocar, mostra todos; ao digitar, filtra (começados com o termo primeiro)
  const achados = itens
    .filter((i) => !t || (i.nome || "").toLowerCase().includes(t))
    .sort((a, b) => {
      if (!t) return (a.nome || "").localeCompare(b.nome || "", "pt-BR");
      const pa = (a.nome || "").toLowerCase().startsWith(t) ? 0 : 1;
      const pb = (b.nome || "").toLowerCase().startsWith(t) ? 0 : 1;
      return pa - pb || (a.nome || "").localeCompare(b.nome || "", "pt-BR");
    });
  const escolher = (id) => {
    onChange({ target: { value: id } });
    setTermo("");
    setAberto(false);
    if (typeof document !== "undefined") document.activeElement?.blur?.();
  };
  return (
    <div className="flex flex-col gap-1" style={{ position: "relative" }}>
      <TextInput
        value={termo}
        placeholder={sel?.nome ? `Atual: ${sel.nome}` : placeholder}
        onFocus={() => { setAberto(true); setTermo(""); }}
        onBlur={() => { setAberto(false); setTermo(""); }}
        onChange={(e) => { setTermo(e.target.value); setAberto(true); }}
      />
      {aberto && (
        <div
          className="flex flex-col gap-1"
          style={{ maxHeight: 260, overflowY: "auto", WebkitOverflowScrolling: "touch" }}
        >
          {achados.map((i) => (
            <button
              key={i.id}
              type="button"
              onMouseDown={(e) => { e.preventDefault(); escolher(i.id); }}
              onTouchEnd={(e) => { e.preventDefault(); escolher(i.id); }}
              className="text-left px-3 py-2 rounded-lg text-sm font-bold"
              style={{ background: i.id === value ? C.amberSoft || C.cardAlt : C.cardAlt, color: C.ink, border: `1px solid ${C.line}` }}
            >
              {i.nome}
            </button>
          ))}
          {achados.length === 0 && (
            <p className="text-xs" style={{ color: C.inkSoft }}>Nenhum nome com "{termo}".</p>
          )}
        </div>
      )}
    </div>
  );
}

function PrimaryButton({ children, onClick, disabled, icon: Icon, tone = "amber" }) {
  const cores = {
    amber: { bg: C.amber500, fg: C.green900, shadow: "rgba(224,165,38,0.35)" },
    green: { bg: C.green700, fg: "#fff", shadow: "rgba(61,122,0,0.35)" },
    blue: { bg: C.blue600, fg: "#fff", shadow: "rgba(0,118,255,0.35)" },
  };
  const cor = cores[tone] || cores.amber;
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="w-full flex items-center justify-center gap-2 rounded-xl py-3 font-bold text-sm active:scale-95 transition-transform"
      style={{
        background: disabled ? "#3A4A41" : cor.bg,
        color: disabled ? C.inkSoft : cor.fg,
        fontFamily: displayFont,
        fontWeight: 800,
        letterSpacing: 0.3,
        boxShadow: disabled ? "none" : `0 4px 14px ${cor.shadow}`,
      }}
    >
      {Icon && <Icon size={16} />}
      {children}
    </button>
  );
}

function PerfilHeader({ perfil, titulo, onTrocar, nomeEmpresa, className = "" }) {
  // Estilo inline sempre vence sobre classe CSS. Então quando usamos o banner
  // (classe topo-dashboard), tiramos o gradiente inline pra deixar o
  // background-image do CSS aparecer por baixo do texto.
  const temBanner = className.includes("topo-dashboard");
  return (
    <header
      className={`px-4 pt-6 pb-5 flex items-start gap-3 ${className}`}
      style={{
        ...(temBanner ? {} : { background: `linear-gradient(135deg, ${C.canvasGlow} 0%, ${C.green900} 100%)` }),
        color: "#fff",
        borderBottom: `1px solid ${C.line}`,
      }}
    >
      <div
        className="rounded-2xl flex items-center justify-center flex-shrink-0"
        style={{
          width: 42,
          height: 42,
          background: `linear-gradient(135deg, ${C.amber500}, ${C.green600})`,
          color: "#fff",
          fontFamily: displayFont,
          fontWeight: 800,
          fontSize: 13,
          letterSpacing: 0.5,
          marginTop: 2,
          boxShadow: `0 0 16px rgba(224,165,38,0.4)`,
        }}
      >
        GAC
      </div>
      <div className="flex-1">
        <div
          className="text-xs uppercase tracking-widest font-bold opacity-70"
          style={{ fontFamily: displayFont }}
        >
          {nomeEmpresa || "CEASA Manager · Pátio"}
        </div>
        <div
          className="text-2xl font-bold leading-tight"
          style={{ fontFamily: displayFont, letterSpacing: 0.2 }}
        >
          {titulo}
        </div>
        <div className="text-xs opacity-60 mt-0.5">{fmtDate(todayISO())}</div>
      </div>
      <button onClick={onTrocar} className="text-xs font-bold opacity-70 flex-shrink-0 text-right">
        {perfil.nome}
        <br />
        Trocar
      </button>
    </header>
  );
}

function ToastBanner({ toast }) {
  return (
    <div
      className="fixed left-1/2 -translate-x-1/2 bottom-6 px-4 py-2 rounded-full text-sm font-bold shadow-lg flex items-center gap-2 z-20"
      style={{ background: C.green700, color: "#fff" }}
    >
      <Check size={14} /> {toast}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Cadastro de Perfil (define acesso: Comprador/Vendedor, Conferente,     */
/* Entregador)                                                            */
/* ---------------------------------------------------------------------- */
const FUNCOES = [
  {
    id: "gestor",
    label: "Comprador",
    desc: "Acesso completo: dashboard, compras, vendas, estoque e contas.",
  },
  {
    id: "vendedor",
    label: "Vendedor",
    desc: "Só estoque, lançar venda e confirmar entregas.",
  },
  {
    id: "conferente",
    label: "Conferente",
    desc: "Acesso só à conferência de compras (chegada de mercadoria).",
  },
  {
    id: "entregador",
    label: "Entregador",
    desc: "Acesso só às entregas com o seu nome como carregador.",
  },
  {
    id: "distribuidor",
    label: "Distribuidor",
    desc: "Só visualização dos pedidos que são pra você — sem editar. Pode pedir aumento de quantidade.",
  },
];

/* ---------------------------------------------------------------------- */
/* Recibo / Pedido — tela dedicada pra imprimir ou salvar como PDF        */
/* (Ctrl+P no navegador → "Salvar como PDF" — funciona sem internet)      */
/* ---------------------------------------------------------------------- */
// Um papel de entrega = um cliente + um dia + o mesmo caminhão (placa, local,
// carregador). Todos os produtos desse grupo saem no mesmo papel. Venda
// cancelada fica de fora.
function agruparEntregasPapel(vendas) {
  const grupos = {};
  (vendas || []).filter((v) => !v.cancelada).forEach((v) => {
    const e = v.entrega || {};
    const chave = [v.clienteId, v.data, e.placa || "", e.localEntrega || "", e.carregador || ""].join("|");
    (grupos[chave] = grupos[chave] || []).push(v);
  });
  return Object.values(grupos);
}

// Recibo de entrega — só pra levar junto com a carga. Não mostra valor,
// preço unitário nem total nenhum: só o essencial pra quem entrega e pra
// quem recebe conferirem que chegou o produto certo, na quantidade certa.
// Imprime o recibo no tamanho escolhido (A4, 80mm ou 58mm). O tamanho vai numa
// regra @page temporária, que é removida depois que a tela de impressão abre.
// No iPhone, window.print() dentro do app não responde. Nesse caso o recibo é copiado
// para uma aba nova do Safari, onde a impressão funciona (Compartilhar > Imprimir).
function ehIOS() {
  const ua = navigator.userAgent || "";
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function imprimirReciboComPapel(tamanho) {
  // METADE: vale de compra em folha A4 deitada, ocupando só metade da folha.
  const metade = tamanho === "METADE";
  const pagina =
    tamanho === "80"
      ? "@page { size: 80mm auto; margin: 3mm 2mm; }"
      : tamanho === "58"
      ? "@page { size: 58mm auto; margin: 2mm 1mm; }"
      : metade
      ? "@page { size: A4 landscape; margin: 8mm; }"
      : "@page { size: A4; margin: 15mm; }";
  const estilo = document.createElement("style");
  estilo.id = "impressao-papel-recibo";
  estilo.textContent =
    pagina +
    " @media print { html, body { background: #fff !important; height: auto !important; overflow: visible !important; } #__next { height: 0 !important; min-height: 0 !important; overflow: hidden !important; background: #fff !important; } body * { visibility: hidden !important; } .recibo-imprimir, .recibo-imprimir * { visibility: visible !important; } .recibo-imprimir { position: absolute !important; top: 0 !important; left: 0 !important; right: 0 !important; width: 100% !important; height: auto !important; overflow: visible !important; background: #fff !important; } .recibo-imprimir > div { max-width: 100% !important; padding: 0 !important; } .recibo-imprimir .print\\:hidden { display: none !important; } }" +
    (metade
      ? " @media print { .recibo-imprimir > div { width: 50% !important; max-width: 50% !important; } .recibo-imprimir button { display: none !important; } }"
      : "");
  document.head.appendChild(estilo);
  window.print();
  setTimeout(() => estilo.remove(), 60000);
}

function ReciboEntregaView({ item, transacoes, cadastros, onFechar }) {
  const cliente = item.avista ? { nome: item.nomeAvulso } : cadastros.clientes.find((c) => c.id === item.clienteId);
  const grupoPapel = agruparEntregasPapel(transacoes?.vendas || []).find((g) => g.some((v) => v.id === item.id)) || [item];
  const unidade = unidadeDoProduto(item.produto, cadastros.produtos);
  const entrega = item.entrega || {};
  const [menuImprimir, setMenuImprimir] = useState(false);
  // (o PDF é preparado pelo MenuGerarPdfRecibo, que está no topo da tela)

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto recibo-imprimir" style={{ background: "#F4F2EA" }}>
      <div className="max-w-md mx-auto p-6" style={{ color: "#1C1B18" }}>
        <div className="flex justify-between items-center mb-6 no-print">
          <button onClick={onFechar} className="flex items-center gap-1 font-bold" style={{ color: "#1F4A30" }}>
            <X size={20} /> Fechar
          </button>
          <div className="flex gap-2 flex-wrap justify-end">
            <MenuGerarPdfRecibo
              formatoFolha="A4"
              nomeBase={`Recibo-Entrega-${slugify(cliente?.nome)}-${item.data}`}
              chave={`entrega|${item.id}`}
            />
            <div className="relative">
              <button
                onClick={() => setMenuImprimir((v) => !v)}
                className="px-3 py-2 rounded-lg font-bold text-sm"
                style={{ background: "#1F4A30", color: "#fff" }}
              >
                Imprimir ▾
              </button>
              {menuImprimir && (
                <div
                  className="absolute right-0 mt-2 rounded-xl shadow-lg overflow-hidden flex flex-col"
                  style={{ background: "#fff", border: "1px solid #D8D4C6", minWidth: 220, zIndex: 60 }}
                >
                  <button
                    onClick={() => {
                      setMenuImprimir(false);
                      imprimirReciboComPapel("A4");
                    }}
                    className="px-4 py-3 text-left font-bold text-sm"
                    style={{ color: "#1F4A30" }}
                  >
                    Imprimir na folha
                  </button>
                  <button
                    onClick={() => {
                      setMenuImprimir(false);
                      imprimirReciboComPapel("80");
                    }}
                    className="px-4 py-3 text-left font-bold text-sm"
                    style={{ color: "#6E6650" }}
                  >
                    Térmica 80mm
                  </button>
                  <button
                    onClick={() => {
                      setMenuImprimir(false);
                      imprimirReciboComPapel("58");
                    }}
                    className="px-4 py-3 text-left font-bold text-sm"
                    style={{ color: "#6E6650" }}
                  >
                    Térmica 58mm
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="border-b-2 pb-4 mb-4" style={{ borderColor: "#1F4A30" }}>
          <div className="text-xs uppercase tracking-widest font-bold" style={{ color: "#6E6650" }}>
            {cadastros.nomeEmpresa || "GAC CEASA Manager"}
          </div>
          <div className="text-2xl font-bold" style={{ color: "#1F4A30" }}>
            Recibo de Entrega
          </div>
          <div className="text-xs mt-1" style={{ color: "#6E6650" }}>
            Data da venda: <b>{fmtDate(item.data)}</b>
          </div>
        </div>

        <div className="mb-4">
          <div className="text-xs uppercase font-bold" style={{ color: "#6E6650" }}>
            Cliente
          </div>
          <div className="text-lg font-bold">{cliente?.nome || "—"}</div>
          {cliente?.cidade && <div className="text-sm" style={{ color: "#6E6650" }}>{cliente.cidade}</div>}
        </div>

        <div className="mb-4 p-3 rounded-lg" style={{ background: "#EDEAE0" }}>
          <div className="text-xs uppercase font-bold mb-1" style={{ color: "#6E6650" }}>
            Produtos desta entrega
          </div>
          {grupoPapel.map((v) => {
            const un = unidadeDoProduto(v.produto, cadastros.produtos);
            const cx = un !== "CX" && Number(v.quantidadeCaixas) > 0 ? ` (${v.quantidadeCaixas} CX)` : "";
            return (
              <div key={v.id} className="mb-1">
                <div className="text-lg font-bold">{v.produto}</div>
                <div className="text-sm" style={{ color: "#1F4A30" }}>
                  {v.quantidade} {un}{cx}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mb-4">
          <div className="text-xs uppercase font-bold mb-1" style={{ color: "#6E6650" }}>
            Dados de Entrega
          </div>
          <div className="text-sm">Placa: {entrega.placa || "—"}</div>
          <div className="text-sm">Local: {entrega.localEntrega || "—"}</div>
          <div className="text-sm">Carregador: {entrega.carregador || "—"}</div>
          <div className="text-sm">
            Caixas Emprestadas: {entrega.caixasEmprestadas ? "Sim" : "Não"}
          </div>
          {entrega.caixasEmprestadas && entrega.obsCaixas && (
            <div className="text-sm mt-1" style={{ color: "#D9861C" }}>
              📦 {entrega.obsCaixas}
            </div>
          )}
        </div>

        <div className="mt-8 pt-4 border-t" style={{ borderColor: "#D8CBA0" }}>
          <div className="text-xs mb-6" style={{ color: "#6E6650" }}>
            Confiro que recebi a mercadoria acima, na quantidade indicada.
          </div>
          <div className="text-xs text-center" style={{ color: "#6E6650" }}>
            _____________________________________
            <br />
            Assinatura de quem recebeu
          </div>
        </div>

        <div className="text-xs text-center mt-8 pt-4 border-t" style={{ color: "#6E6650", borderColor: "#D8CBA0" }}>
          Documento gerado pelo GAC CEASA Manager — {fmtDate(item.data)}
        </div>
      </div>

      <style jsx global>{`
        @page {
          margin: 15mm;
        }
        @media print {
          nav,
          header,
          .no-print {
            display: none !important;
          }
          body {
            margin: 0;
          }
          .recibo-imprimir {
            position: static !important;
            inset: auto !important;
            overflow: visible !important;
            height: auto !important;
            background: #fff !important;
          }
        }
      `}</style>
    </div>
  );
}

// Um pedido de venda = um cliente + um dia, com todos os produtos dentro.
// Só a primeira venda desse grupo mostra o botão de imprimir, pra não sair
// um documento igual por produto.
function ehPrimeiraVendaDoPedido(v, vendas) {
  // Venda à vista: cada uma é um pedido próprio (com o próprio vale)
  if (v.avista) return true;
  return (vendas || []).find((x) => !x.cancelada && !x.avista && x.clienteId === v.clienteId && x.data === v.data)?.id === v.id;
}

// Gera o PDF do recibo a partir da própria tela (A4 para pedido, A4 deitada na metade para vale).
// Captura o recibo como imagem (mesmo caminho para o pedido individual e para o lote).
async function capturarRecibo(area, formato) {
  const alvo = area.querySelector(":scope > div") || area;
  const copia = alvo.cloneNode(true);
  copia.querySelectorAll(".no-print, button").forEach((e) => e.remove());
  // formato: "A4" (folha inteira), "METADE" (meia folha deitada), "80" (térmica 80mm) ou "58" (térmica 58mm)
  const termica = formato === "80" || formato === "58";
  const metade = formato === "METADE";
  const larguraPapel = formato === "80" ? 80 : formato === "58" ? 58 : 0;
  const margemTermica = termica ? (formato === "80" ? 3 : 2) : 0;
  const larguraMm = termica ? larguraPapel - margemTermica * 2 : metade ? 140 : 190;
  const wrap = document.createElement("div");
  // Térmica: o vale é montado numa largura de meia folha (140mm) e reduzido para o rolo.
  // Montar direto na largura do rolo deixava o recibo muito alto (o texto quebra em muitas linhas).
  const larguraLayoutMm = termica ? 140 : larguraMm;
  wrap.style.cssText = `position:fixed;left:-10000px;top:0;background:#fff;color:#1C1B18;width:${larguraLayoutMm * 3.78}px;`;
  wrap.appendChild(copia);
  document.body.appendChild(wrap);
  try {
    const html2canvas = (await import("html2canvas")).default;
    const canvas = await html2canvas(wrap, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
    const imgData = canvas.toDataURL("image/jpeg", 0.92);
    const imgH = canvas.height * (larguraMm / canvas.width);
    return { imgData, imgH, larguraMm, larguraPapel, margemTermica, termica, metade };
  } finally {
    wrap.remove();
  }
}

async function gerarArquivoPdfRecibo(area, formato, nomeArquivo) {
  const { imgData, imgH, larguraMm, larguraPapel, margemTermica, termica, metade } = await capturarRecibo(area, formato);
  const { jsPDF } = await import("jspdf");
  let pdf;
  if (termica) {
    // Térmica: a página tem a largura do rolo e a altura do próprio recibo (um só trecho contínuo)
    pdf = new jsPDF({ unit: "mm", format: [larguraPapel, imgH + margemTermica * 2] });
    pdf.addImage(imgData, "JPEG", margemTermica, margemTermica, larguraMm, imgH);
    return new File([pdf.output("blob")], nomeArquivo, { type: "application/pdf" });
  }
  pdf = new jsPDF({ orientation: metade ? "landscape" : "portrait", unit: "mm", format: "a4" });
  const alturaUtil = metade ? 194 : 281;
  let restante = imgH;
  let deslocamento = 0;
  while (restante > 0) {
    pdf.addImage(imgData, "JPEG", 8, 8 - deslocamento, larguraMm, imgH);
    restante -= alturaUtil;
    deslocamento += alturaUtil;
    if (restante > 0) pdf.addPage();
  }
  return new File([pdf.output("blob")], nomeArquivo, { type: "application/pdf" });
}

// Botão Gerar PDF em lista: folha (A4 ou meia folha), térmica 80mm e térmica 58mm.
// Prepara os três arquivos ao abrir a tela, para o compartilhamento abrir direto no toque.
function MenuGerarPdfRecibo({ formatoFolha, nomeBase, chave }) {
  const [arquivos, setArquivos] = useState({});
  const [status, setStatus] = useState("Preparando PDF...");
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    let cancelado = false;
    setArquivos({});
    setStatus("Preparando PDF...");
    const timer = setTimeout(async () => {
      const area = document.querySelector(".recibo-imprimir");
      if (!area) return;
      const formatos = [
        [formatoFolha, formatoFolha === "METADE" ? "meia-folha" : "folha"],
        ["80", "80mm"],
        ["58", "58mm"],
      ];
      for (const [fmt, rotulo] of formatos) {
        try {
          const arquivo = await gerarArquivoPdfRecibo(area, fmt, `${nomeBase}-${rotulo}.pdf`);
          if (cancelado) return;
          setArquivos((atual) => ({ ...atual, [fmt]: arquivo }));
        } catch (e) {
          // Se um formato falhar, os outros continuam disponíveis
        }
      }
      if (!cancelado) setStatus("");
    }, 300);
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  const pronto = Object.keys(arquivos).length > 0;
  const opcoes = [
    { fmt: formatoFolha, texto: formatoFolha === "METADE" ? "PDF meia folha" : "PDF folha A4" },
    { fmt: "80", texto: "PDF 80mm" },
    { fmt: "58", texto: "PDF 58mm" },
  ];

  return (
    <div className="relative">
      <button
        onClick={() => pronto && setAberto((v) => !v)}
        disabled={!pronto}
        className="px-3 py-2 rounded-xl font-bold text-sm text-white"
        style={{ background: "#2E6DA4", opacity: pronto ? 1 : 0.6 }}
      >
        {pronto ? "Gerar PDF ▾" : status}
      </button>
      {aberto && pronto && (
        <div
          className="absolute right-0 mt-2 rounded-xl shadow-lg overflow-hidden flex flex-col"
          style={{ background: "#fff", border: "1px solid #D8D4C6", minWidth: 220, zIndex: 60 }}
        >
          {opcoes.map((o) => (
            <button
              key={o.fmt}
              onClick={() => {
                setAberto(false);
                if (arquivos[o.fmt]) compartilharArquivoPdf(arquivos[o.fmt]);
              }}
              disabled={!arquivos[o.fmt]}
              className="px-4 py-3 text-left font-bold text-sm"
              style={{ color: "#2E6DA4", opacity: arquivos[o.fmt] ? 1 : 0.5 }}
            >
              {o.texto}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

async function compartilharArquivoPdf(arquivo) {
  // Aceita um arquivo ou uma lista (um PDF por recibo, cada um vira um trabalho de impressão).
  const lista = Array.isArray(arquivo) ? arquivo : [arquivo];
  if (navigator.canShare && navigator.canShare({ files: lista })) {
    try {
      await navigator.share({ files: lista, title: lista[0].name });
    } catch (e) {
      // Cancelou a folha de compartilhar: não é erro.
    }
    return;
  }
  // Sem compartilhamento de arquivo (computador): baixa cada PDF.
  lista.forEach((f, i) => {
    setTimeout(() => {
      const url = window.URL.createObjectURL(f);
      const link = document.createElement("a");
      link.href = url;
      link.download = f.name;
      link.click();
      setTimeout(() => window.URL.revokeObjectURL(url), 60000);
    }, i * 400);
  });
}

function ReciboView({ tipo, item, cadastros, onFechar, transacoes }) {
  const isVenda = tipo === "venda";
  const [menuImprimir, setMenuImprimir] = useState(false);
  const pessoaRecibo = isVenda
    ? (item.avista ? item.nomeAvulso : cadastros.clientes.find((c) => c.id === item.clienteId)?.nome)
    : cadastros.produtores.find((p) => p.id === item.produtorId)?.nome;

  // Para vendas: agrupa TODAS as vendas do mesmo cliente
  // Para compras: agrupa TODAS as compras do mesmo clienteDestino
  const parte = isVenda
    ? (item.avista ? { nome: item.nomeAvulso } : cadastros.clientes.find((c) => c.id === item.clienteId))
    : cadastros.produtores.find((p) => p.id === item.produtorId);

  const clienteDestino = !isVenda && item.clienteDestino
    ? cadastros.clientes.find((c) => c.id === item.clienteDestino)
    : null;

  // Agregar vendas/compras do mesmo destino
  // Vale de compra = específico por Fornecedor + Cliente Destino + Data (um vale = um fornecedor, um dia)
  // Pedido de venda = específico por Cliente + Data
  const itens = isVenda
    ? (transacoes?.vendas || []).filter(v => item.avista ? (item.grupoAvista ? v.grupoAvista === item.grupoAvista : v.id === item.id) : (!v.avista && v.clienteId === item.clienteId && v.data === item.data && !v.cancelada))
    : (transacoes?.compras || []).filter(
        c => c.clienteDestino === item.clienteDestino && c.produtorId === item.produtorId && c.data === item.data && !c.cancelada
      );

  const fornecedores = isVenda ? [] : fornecedoresDoGrupo(itens, cadastros);
  // Para compras: agrupar por fornecedor e calcular desconto individual
  let itensAgrupados = itens;
  let totalSubtotal = 0;
  let totalDesconto = 0;

  if (!isVenda) {
    // Compras: calcular desconto de cada fornecedor individualmente
    itensAgrupados = itens.map(comp => {
      const produtor = cadastros.produtores.find(p => p.id === comp.produtorId);
      const desconto = produtor?.temDescontoFundoRural ? comp.valorTotal * 0.0163 : 0;
      totalSubtotal += Number(comp.valorTotal);
      totalDesconto += desconto;
      return { ...comp, desconto, produtor };
    });
  } else {
    // Vendas: verificar desconto fundo rural do cliente
    const cliente = cadastros.clientes.find(c => c.id === item.clienteId);
    const temDesconto = cliente?.temDescontoFundoRural;
    totalSubtotal = itens.reduce((s, i) => s + Number(i.valorTotal), 0);
    if (temDesconto) {
      totalDesconto = totalSubtotal * 0.0163;
    }
  }

  // Perdas descontadas do produtor nas compras deste vale (ficam no vale da data escolhida)
  const idsComprasVale = new Set(itens.map((c) => c.id));
  const perdasNoVale = !isVenda
    ? (transacoes?.perdas || []).filter((p) => p.compraId && idsComprasVale.has(p.compraId))
    : [];
  const totalPerdasVale = perdasNoVale.reduce((s, p) => s + Number(p.valorPerdido || 0), 0);

  const totalGeral = totalSubtotal - totalDesconto - totalPerdasVale;
  const totalCx = itens.reduce(
    (s, i) => s + caixasEquivalentes(i, cadastros.produtos),
    0
  );

  const titulo = isVenda ? "Pedido de Venda" : "Vale de Compra";
  const rotuloParte = isVenda ? "Cliente" : fornecedores.length > 1 ? "Fornecedores" : "Fornecedor";

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto recibo-imprimir"
      style={{ background: "#F4F2EA" }}
    >
      <div className="mx-auto max-w-md py-6 px-6" style={{ color: "#1C1B18" }}>
        <div className="flex items-center justify-between mb-6 print:hidden">
          <button
            onClick={onFechar}
            className="text-sm font-bold flex items-center gap-1"
            style={{ color: "#1F4A30" }}
          >
            <X size={16} /> Fechar
          </button>
          <div className="flex gap-2 items-start">
            <MenuGerarPdfRecibo
              formatoFolha={isVenda ? "A4" : "METADE"}
              nomeBase={`${isVenda ? "Pedido" : "Vale"}-${slugify(pessoaRecibo)}-${item.data}`}
              chave={`${tipo}|${item.data}|${item.clienteId || ""}|${item.produtorId || ""}|${item.clienteDestino || ""}`}
            />
          <div className="relative">
            <button
              onClick={() => setMenuImprimir((v) => !v)}
              className="px-4 py-2 rounded-xl font-bold text-sm text-white"
              style={{ background: "#1F4A30" }}
            >
              Imprimir ▾
            </button>
            {menuImprimir && (
              <div
                className="absolute right-0 mt-2 rounded-xl shadow-lg overflow-hidden flex flex-col"
                style={{ background: "#fff", border: "1px solid #D8D4C6", minWidth: 220, zIndex: 60 }}
              >
                <button
                  onClick={() => {
                    setMenuImprimir(false);
                    imprimirReciboComPapel(isVenda ? "A4" : "METADE");
                  }}
                  className="px-4 py-3 text-left font-bold text-sm"
                  style={{ color: "#1F4A30" }}
                >
                  Imprimir na folha
                </button>
                <button
                  onClick={() => {
                    setMenuImprimir(false);
                    imprimirReciboComPapel("80");
                  }}
                  className="px-4 py-3 text-left font-bold text-sm"
                  style={{ color: "#6E6650" }}
                >
                  Térmica 80mm
                </button>
                <button
                  onClick={() => {
                    setMenuImprimir(false);
                    imprimirReciboComPapel("58");
                  }}
                  className="px-4 py-3 text-left font-bold text-sm"
                  style={{ color: "#6E6650" }}
                >
                  Térmica 58mm
                </button>
              </div>
            )}
          </div>
          </div>
        </div>

        <div className="border-b-2 pb-4 mb-4" style={{ borderColor: "#1F4A30" }}>
          <div className="text-xs uppercase tracking-widest font-bold" style={{ color: "#6E6650" }}>
            {cadastros.nomeEmpresa || "GAC CEASA Manager"}
          </div>
          <div className="text-2xl font-bold" style={{ color: "#1F4A30" }}>
            {titulo}
          </div>
          <div className="text-xs mt-1" style={{ color: "#6E6650" }}>
            Data da {isVenda ? "venda" : "compra"}: <b>{fmtDate(item.data)}</b>
          </div>
        </div>

        <div className="mb-4">
          <div className="text-xs uppercase font-bold mb-1" style={{ color: "#6E6650" }}>
            {rotuloParte}
          </div>
          {(isVenda ? [parte] : fornecedores).map((p, k) => (
            <div key={k} className={k > 0 ? "mt-3" : ""}>
              <div className="text-lg font-bold">{p ? p.nome : "—"}</div>
              {p && p.cidade && (
                <div className="text-sm" style={{ color: "#6E6650" }}>
                  {p.cidade}
                </div>
              )}
              {p && p.telefone && (
                <div className="text-sm" style={{ color: "#6E6650" }}>
                  Tel: {p.telefone}
                </div>
              )}
              {p && p.pagamento && (
                <div className="mt-2 p-2 rounded" style={{ background: "#EDEAE0" }}>
                  <div className="text-xs uppercase font-bold" style={{ color: "#6E6650" }}>
                    Forma de Pagamento
                  </div>
                  <div className="text-sm font-bold" style={{ color: "#1F4A30" }}>
                    {p.pagamento}
                  </div>
                  {p.pagamento !== "BOLETO" && p.chavePix && (
                    <div className="text-sm mt-1" style={{ color: "#1F4A30" }}>
                      <span className="font-bold">Chave Pix:</span> {p.chavePix}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {!isVenda && clienteDestino && (
          <div className="mb-4 p-3 rounded-lg" style={{ background: "#EDEAE0" }}>
            <div className="text-xs uppercase font-bold mb-1" style={{ color: "#6E6650" }}>
              Para Quem (Cliente Destino)
            </div>
            <div className="text-lg font-bold">{clienteDestino.nome}</div>
            {clienteDestino.cidade && (
              <div className="text-sm" style={{ color: "#6E6650" }}>
                {clienteDestino.cidade}
              </div>
            )}
            {clienteDestino.telefone && (
              <div className="text-sm" style={{ color: "#6E6650" }}>
                Tel: {clienteDestino.telefone}
              </div>
            )}
          </div>
        )}

        <table className="w-full text-sm mb-4" style={{ borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ borderBottom: "2px solid #1F4A30" }}>
              <th className="text-left py-2">Produto</th>
              <th className="text-right py-2">Qtd.</th>
              <th className="text-right py-2">Valor Unit.</th>
              <th className="text-right py-2">Total</th>
            </tr>
          </thead>
          <tbody>
            {itens.map((i, idx) => {
              const precoUnitario = isVenda ? i.precoUnit : i.valorUnit;
              const totalItem = Number(i.quantidade) * Number(precoUnitario);
              const unidadeItem = unidadeDoProduto(i.produto, cadastros.produtos);
              const mostrarCaixasItem = unidadeItem !== "CX" && Number(i.quantidadeCaixas) > 0;
              return (
              <tr key={idx} style={{ borderBottom: "1px solid #D8CBA0" }}>
                <td className="py-2">{i.produto}{!isVenda && fornecedores.length > 1 && (<div className="text-xs" style={{ color: "#6E6650" }}>{nomeFornecedor(i.produtorId, cadastros)}</div>)}</td>
                <td className="text-right py-2">
                  {i.quantidade} {unidadeItem}
                  {mostrarCaixasItem && ` (${i.quantidadeCaixas} CX)`}
                </td>
                <td className="text-right py-2">{fmtMoney(precoUnitario)}</td>
                <td className="text-right py-2 font-bold">{fmtMoney(totalItem)}</td>
              </tr>
            );
            })}
          </tbody>
        </table>

        <div className="flex justify-between items-end mb-6">
          <div className="text-left">
            <div className="text-xs uppercase font-bold mb-1" style={{ color: "#6E6650" }}>
              Total em Caixas
            </div>
            <div className="text-lg font-bold" style={{ color: "#1F4A30" }}>
              {totalCx.toFixed(1).replace(/\.0$/, "")} CX
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs uppercase font-bold mb-1" style={{ color: "#6E6650" }}>
              Subtotal
            </div>
            <div className="text-lg" style={{ fontFamily: "monospace" }}>
              {fmtMoney(totalSubtotal)}
            </div>
            {totalDesconto > 0 && (
              <>
                <div className="text-xs uppercase font-bold mt-2 mb-1" style={{ color: "#D9861C" }}>
                  Desconto (-1.63%)
                </div>
                <div className="text-lg" style={{ fontFamily: "monospace", color: "#D9861C" }}>
                  -{fmtMoney(totalDesconto)}
                </div>
              </>
            )}
            {perdasNoVale.map((p) => (
              <div key={p.id}>
                <div className="text-xs uppercase font-bold mt-2 mb-1" style={{ color: "#C0392B" }}>
                  Perda descontada: {Number(p.quantidade)} {p.produto} ({p.motivo || "perda"})
                </div>
                <div className="text-lg" style={{ fontFamily: "monospace", color: "#C0392B" }}>
                  -{fmtMoney(Number(p.valorPerdido || 0))}
                </div>
              </div>
            ))}
            <div className="text-xs uppercase font-bold mt-3 mb-1 pt-2 border-t" style={{ color: "#6E6650", borderColor: "#D8CBA0" }}>
              Total {isVenda ? "do Pedido" : "do Vale"}
            </div>
            <div className="text-2xl font-bold" style={{ color: "#1F4A30" }}>
              {fmtMoney(totalGeral)}
            </div>
          </div>
        </div>

        {isVenda && (
          <div className="mb-4 text-sm">
            <span className="font-bold">Status do pagamento: </span>
            {item.status || "—"}
          </div>
        )}

        {isVenda && item.entrega && (
          <div className="mb-6 p-3 rounded-lg" style={{ background: "#EDEAE0" }}>
            <div className="text-xs uppercase font-bold mb-1" style={{ color: "#6E6650" }}>
              Dados de Entrega
            </div>
            <div className="text-sm">Placa: {item.entrega.placa || "—"}</div>
            <div className="text-sm">Local: {item.entrega.localEntrega || "—"}</div>
            <div className="text-sm">Carregador: {item.entrega.carregador || "—"}</div>
            <div className="text-sm">
              Caixas Emprestadas: {item.entrega.caixasEmprestadas ? "Sim" : "Não"}
              {item.entrega.caixasEmprestadas && item.entrega.obsCaixas ? ` — ${item.entrega.obsCaixas}` : ""}
            </div>
          </div>
        )}

        <div className="text-xs text-center mt-8 pt-4 border-t" style={{ color: "#6E6650", borderColor: "#D8CBA0" }}>
          Documento gerado pelo GAC CEASA Manager — {fmtDate(item.data)}
        </div>
      </div>

      <style jsx global>{`
        @page {
          margin: 15mm;
        }
        @media print {
          nav,
          header {
            display: none !important;
          }
          body {
            margin: 0;
          }
          .recibo-imprimir {
            position: static !important;
            inset: auto !important;
            overflow: visible !important;
            height: auto !important;
            background: #fff !important;
          }
        }
      `}</style>
    </div>
  );
}

function CadastroPerfil({ onSalvar }) {
  const [nome, setNome] = useState("");
  const [funcao, setFuncao] = useState("gestor");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  const tentarEntrar = async () => {
    setErro("");
    setEnviando(true);
    const resultado = await onSalvar({ nome: nome.trim(), funcao });
    setEnviando(false);
    if (resultado && !resultado.ok) {
      setErro(resultado.message || "Não foi possível entrar.");
    }
  };

  return (
    <div
      className="mx-auto max-w-md lg:max-w-2xl flex flex-col items-center justify-center px-6"
      style={{ background: "linear-gradient(160deg, #173A26 0%, #0B2417 55%, #081C11 100%)", minHeight: "100vh", boxShadow: "0 0 60px rgba(0,0,0,0.5)" }}
    >
      <div
        className="rounded-full flex items-center justify-center mb-4"
        style={{
          width: 56,
          height: 56,
          border: `2px solid ${C.amber500}`,
          color: C.amber500,
          fontFamily: displayFont,
          fontWeight: 800,
          fontSize: 16,
        }}
      >
        GAC
      </div>
      <div
        className="text-xl font-bold mb-1 text-center"
        style={{ fontFamily: displayFont, color: C.ink }}
      >
        Quem é você?
      </div>
      <p className="text-xs text-center mb-5" style={{ color: C.inkSoft }}>
        Cadastre seu nome e sua função pra liberar o acesso certo neste
        aparelho.
      </p>
      <Card className="w-full">
        <Field label="Seu nome">
          <TextInput
            placeholder="Ex: Marcos"
            value={nome}
            onChange={(e) => {
              setNome(e.target.value);
              setErro("");
            }}
            autoFocus
          />
        </Field>
        <Field label="Função">
          <div className="flex flex-col gap-2">
            {FUNCOES.map((f) => (
              <button
                key={f.id}
                onClick={() => {
                  setFuncao(f.id);
                  setErro("");
                }}
                className="text-left rounded-xl p-3"
                style={{
                  border: `2px solid ${funcao === f.id ? C.amber500 : C.line}`,
                  background: funcao === f.id ? C.cardAlt : "transparent",
                }}
              >
                <div className="font-bold text-sm" style={{ color: C.ink }}>
                  {f.label}
                </div>
                <div className="text-xs mt-0.5" style={{ color: C.inkSoft }}>
                  {f.desc}
                </div>
              </button>
            ))}
          </div>
        </Field>
        {erro && (
          <div
            className="flex items-center gap-2 text-xs font-bold mb-3 px-2 py-2 rounded"
            style={{ background: C.rustSoft, color: C.rust }}
          >
            <AlertTriangle size={14} />
            {erro}
          </div>
        )}
        <PrimaryButton disabled={!nome.trim() || enviando} onClick={tentarEntrar} icon={Check}>
          {enviando ? "Verificando…" : "Entrar"}
        </PrimaryButton>
      </Card>
      <p className="text-xs text-center mt-4" style={{ color: C.inkSoft }}>
        O acesso de Comprador/Vendedor e de Distribuidor só é liberado pra
        nomes já cadastrados na lista de autorizados. Conferente e Entregador
        não precisam de cadastro prévio.
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Mensalidade: dados de pagamento e aviso do dia 30 do teste               */
/* ---------------------------------------------------------------------- */
const VALOR_MENSALIDADE = "R$ 169,90";
const CHAVE_PIX = "05564849914";
const WHATSAPP_NUMERO = "5544998942726"; // com código do país (55) + DDD, sem espaço/traço

// Dia de cobrança: dia 30 do teste (empresa em teste) e dia 30 de cada mês (empresa paga).
function ehDiaDeCobranca(empresa) {
  const hoje = new Date();
  if (empresa.ehPago) return hoje.getDate() === 30;
  if (!empresa.trialIniciadoEm) return empresa.diasRestantesTeste === 0; // sessão antiga, sem a data do início
  const dias = Math.floor((hoje.getTime() - new Date(empresa.trialIniciadoEm).getTime()) / 86400000);
  return dias === 30;
}

function avisoMensalidadeFechadoHoje(codigoAcesso) {
  try {
    return localStorage.getItem(`avisoMensalidade:${codigoAcesso}:${todayISO()}`) === "1";
  } catch {
    return false;
  }
}

function fecharAvisoMensalidadeHoje(codigoAcesso) {
  try {
    localStorage.setItem(`avisoMensalidade:${codigoAcesso}:${todayISO()}`, "1");
  } catch {
    /* localStorage indisponível: o aviso volta na próxima vez que o app for atualizado */
  }
}

// Pop-up de cobrança. Fica na tela até a empresa clicar em "Já paguei", que abre o
// WhatsApp com a mensagem pronta pra você e tira o aviso da tela.
function AvisoMensalidade({ empresa, onJaPaguei }) {
  const mensagem = encodeURIComponent(
    `Olá! Já paguei a mensalidade do GAC CEASA Manager.\nEmpresa: ${empresa.nomeEmpresa}\nCódigo de acesso: ${empresa.codigoAcesso}\nPode confirmar minha liberação?`
  );
  const titulo = empresa.ehPago ? "Hoje é dia da mensalidade" : "Seu teste grátis termina hoje";
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      style={{ background: "rgba(0,0,0,0.6)" }}
    >
      <Card className="w-full max-w-sm" style={{ borderColor: C.amber500 }}>
        <div className="font-bold text-base">{titulo}</div>
        <div className="text-sm mt-2" style={{ color: C.inkSoft }}>
          Pra continuar usando sem interrupção, faça o pagamento da mensalidade de {VALOR_MENSALIDADE} pelo Pix:
        </div>
        <div className="font-bold text-sm mt-3 break-all">Chave Pix: {CHAVE_PIX}</div>
        <a
          href={`https://wa.me/${WHATSAPP_NUMERO}?text=${mensagem}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onJaPaguei}
          className="block text-center w-full px-4 py-3 rounded-lg font-bold text-sm mt-4"
          style={{ background: C.green700, color: "#fff" }}
        >
          ✅ Já paguei
        </a>
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Login/Cadastro de Empresa                                              */
/* ---------------------------------------------------------------------- */
function EmpresaLoginView({ onEntrar }) {
  const [modo, setModo] = useState("login"); // "login" | "cadastro"
  const [nomeEmpresa, setNomeEmpresa] = useState("");
  const [codigoAcesso, setCodigoAcesso] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [avisoCadastro, setAvisoCadastro] = useState("");
  const [empresaExpirada, setEmpresaExpirada] = useState(null); // { nomeEmpresa, codigoAcesso } | null
  const [mostrarEsqueciSenha, setMostrarEsqueciSenha] = useState(false);
  const [codigoRecuperacao, setCodigoRecuperacao] = useState("");
  const [enviandoRecuperacao, setEnviandoRecuperacao] = useState(false);
  const [erroRecuperacao, setErroRecuperacao] = useState("");
  const [emailEnviadoPara, setEmailEnviadoPara] = useState(null); // string mascarada, ou null

  const fazerLogin = async () => {
    if (!codigoAcesso.trim() || !senha) return;
    setCarregando(true);
    setErro("");
    try {
      const r = await fetch("/api/empresa-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigoAcesso, senha }),
      });
      const j = await r.json();
      if (!j.ok) {
        if ((j.testeExpirado || j.mensalidadeVencida) && j.empresa) {
          setEmpresaExpirada({ ...j.empresa, mensalidadeVencida: !!j.mensalidadeVencida, mesReferencia: j.mesReferencia || "" });
          setCarregando(false);
          return;
        }
        setErro(j.erro || "Não foi possível entrar.");
        setCarregando(false);
        return;
      }
      onEntrar(j.sessao, j.empresa);
    } catch (e) {
      setErro((e && e.message) || String(e));
      setCarregando(false);
    }
  };

  const fazerCadastro = async () => {
    if (!nomeEmpresa.trim() || !codigoAcesso.trim() || !email.trim() || !senha) return;
    setCarregando(true);
    setErro("");
    try {
      const r = await fetch("/api/empresa-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nomeEmpresa, codigoAcesso, email, senha }),
      });
      const j = await r.json();
      if (!j.ok) {
        setErro(j.erro || "Não foi possível cadastrar.");
        setCarregando(false);
        return;
      }
      setAvisoCadastro("Empresa cadastrada! Entrando...");
      // Já loga direto em seguida, sem obrigar a pessoa a digitar tudo de novo
      const rLogin = await fetch("/api/empresa-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigoAcesso, senha }),
      });
      const jLogin = await rLogin.json();
      if (!jLogin.ok) {
        setErro(jLogin.erro || "Cadastrou, mas não conseguiu entrar automaticamente. Tenta fazer login.");
        setModo("login");
        setCarregando(false);
        return;
      }
      onEntrar(jLogin.sessao, jLogin.empresa);
    } catch (e) {
      setErro((e && e.message) || String(e));
      setCarregando(false);
    }
  };


  const solicitarRecuperacao = async () => {
    if (!codigoRecuperacao.trim()) return;
    setEnviandoRecuperacao(true);
    setErroRecuperacao("");
    try {
      const r = await fetch("/api/empresa-esqueci-senha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigoAcesso: codigoRecuperacao }),
      });
      const j = await r.json();
      if (!j.ok) {
        setErroRecuperacao(j.erro || "Não foi possível enviar o link de recuperação.");
        setEnviandoRecuperacao(false);
        return;
      }
      setEmailEnviadoPara(j.emailMascarado || "seu e-mail cadastrado");
      setEnviandoRecuperacao(false);
    } catch (e) {
      setErroRecuperacao((e && e.message) || String(e));
      setEnviandoRecuperacao(false);
    }
  };

  if (mostrarEsqueciSenha) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6"
        style={{ background: C.green900 }}
      >
        <div className="w-full max-w-sm">
          <div className="text-center mb-6">
            <div
              className="w-16 h-16 rounded-2xl mx-auto mb-3 flex items-center justify-center font-bold text-2xl"
              style={{ background: C.amber500, color: C.green900 }}
            >
              GAC
            </div>
            <div className="text-white font-bold text-xl" style={{ fontFamily: displayFont }}>
              Esqueci minha senha
            </div>
          </div>

          <Card>
            {emailEnviadoPara ? (
              <>
                <div className="text-center mb-2">
                  <div
                    className="w-12 h-12 rounded-full mx-auto mb-3 flex items-center justify-center"
                    style={{ background: C.amberSoft }}
                  >
                    <Check size={22} style={{ color: C.amber500 }} />
                  </div>
                  <div className="font-bold text-sm mb-1" style={{ color: C.ink }}>
                    Link enviado!
                  </div>
                  <p className="text-xs" style={{ color: C.inkSoft }}>
                    Mandamos um link de recuperação pra <b>{emailEnviadoPara}</b>. Abre o
                    e-mail no celular ou computador, clica no link e crie uma senha nova.
                  </p>
                </div>
              </>
            ) : (
              <>
                <p className="text-xs mb-3" style={{ color: C.inkSoft }}>
                  Digite o código de acesso da empresa. Vamos mandar um link de
                  recuperação pro e-mail que está cadastrado.
                </p>
                <Field label="Código de Acesso">
                  <TextInput
                    placeholder="Ex: aguabranca"
                    value={codigoRecuperacao}
                    onChange={(e) => {
                      setCodigoRecuperacao(e.target.value);
                      setErroRecuperacao("");
                    }}
                    autoCapitalize="none"
                    autoFocus
                  />
                </Field>
                {erroRecuperacao && (
                  <div className="text-sm mb-3 p-2 rounded" style={{ background: "#4A1F1F", color: "#FF8080" }}>
                    {erroRecuperacao}
                  </div>
                )}
                <PrimaryButton
                  onClick={solicitarRecuperacao}
                  icon={Shield}
                  disabled={enviandoRecuperacao || !codigoRecuperacao.trim()}
                >
                  {enviandoRecuperacao ? "Enviando…" : "Enviar link de recuperação"}
                </PrimaryButton>
              </>
            )}
          </Card>

          <button
            onClick={() => {
              setMostrarEsqueciSenha(false);
              setEmailEnviadoPara(null);
              setCodigoRecuperacao("");
              setErroRecuperacao("");
            }}
            className="text-xs text-center w-full mt-4"
            style={{ color: "rgba(255,255,255,0.6)" }}
          >
            ← Voltar pro login
          </button>
        </div>
      </div>
    );
  }

  if (empresaExpirada) {
    const mensagemWhats = encodeURIComponent(
      `Olá! Fiz o pagamento da mensalidade do GAC CEASA Manager.\nEmpresa: ${empresaExpirada.nomeEmpresa}\nCódigo de acesso: ${empresaExpirada.codigoAcesso}\nPode confirmar minha liberação?`
    );
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6"
        style={{ background: C.green900 }}
      >
        <div className="w-full max-w-sm">
          <div className="text-center mb-6">
            <div
              className="w-16 h-16 rounded-2xl mx-auto mb-3 flex items-center justify-center font-bold text-2xl"
              style={{ background: C.amber500, color: C.green900 }}
            >
              GAC
            </div>
            <div className="text-white font-bold text-xl" style={{ fontFamily: displayFont }}>
              {empresaExpirada.mensalidadeVencida ? "Mensalidade em aberto" : "Seu teste grátis acabou"}
            </div>
            {empresaExpirada.mensalidadeVencida && empresaExpirada.mesReferencia && (
              <div className="text-sm mt-1" style={{ color: "rgba(255,255,255,0.85)" }}>
                A mensalidade de {empresaExpirada.mesReferencia} venceu dia 30 e não consta como paga.
              </div>
            )}
            <div className="text-sm mt-1" style={{ color: "rgba(255,255,255,0.7)" }}>
              {empresaExpirada.nomeEmpresa}
            </div>
          </div>

          <Card>
            <div className="text-center mb-4">
              <div className="text-xs uppercase font-bold" style={{ color: C.inkSoft }}>
                Assinatura mensal
              </div>
              <div className="text-3xl font-bold" style={{ color: C.green700 }}>
                {VALOR_MENSALIDADE}
              </div>
              <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
                por mês, já com implantação e suporte inclusos
              </div>
            </div>

            <div className="mb-4 p-3 rounded-lg" style={{ background: C.cardAlt }}>
              <div className="text-xs uppercase font-bold mb-1" style={{ color: C.inkSoft }}>
                Chave Pix
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm" style={{ fontFamily: monoFont }}>
                  {CHAVE_PIX}
                </span>
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(CHAVE_PIX);
                  }}
                  className="text-xs font-bold px-3 py-1.5 rounded-lg flex-shrink-0"
                  style={{ background: C.amber500, color: C.green900 }}
                >
                  Copiar
                </button>
              </div>
            </div>

            <a
              href={`https://wa.me/${WHATSAPP_NUMERO}?text=${mensagemWhats}`}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-center w-full px-4 py-3 rounded-lg font-bold text-sm"
              style={{ background: "#25D366", color: "#0B1F17" }}
            >
              ✓ Já paguei, avisar no WhatsApp
            </a>

            <p className="text-xs text-center mt-4" style={{ color: C.inkSoft }}>
              Depois que confirmarmos o pagamento, seu acesso é liberado na hora.
            </p>
          </Card>

          <button
            onClick={() => setEmpresaExpirada(null)}
            className="text-xs text-center w-full mt-4"
            style={{ color: "rgba(255,255,255,0.6)" }}
          >
            ← Voltar pro login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center p-6"
      style={{ background: C.green900 }}
    >
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <div
            className="w-16 h-16 rounded-2xl mx-auto mb-3 flex items-center justify-center font-bold text-2xl"
            style={{ background: C.amber500, color: C.green900 }}
          >
            GAC
          </div>
          <div className="text-white font-bold text-xl" style={{ fontFamily: displayFont }}>
            CEASA Manager
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 mb-4">
          <button
            onClick={() => {
              setModo("login");
              setErro("");
            }}
            className="py-2.5 rounded-lg font-bold text-sm"
            style={{
              background: modo === "login" ? C.amber500 : "rgba(255,255,255,0.1)",
              color: modo === "login" ? C.green900 : "#fff",
            }}
          >
            Entrar
          </button>
          <button
            onClick={() => {
              setModo("cadastro");
              setErro("");
            }}
            className="py-2.5 rounded-lg font-bold text-sm"
            style={{
              background: modo === "cadastro" ? C.amber500 : "rgba(255,255,255,0.1)",
              color: modo === "cadastro" ? C.green900 : "#fff",
            }}
          >
            Criar Empresa
          </button>
        </div>

        <Card>
          {modo === "cadastro" && (
            <Field label="Nome da Empresa">
              <TextInput
                placeholder="Ex: Marquinhos Batata"
                value={nomeEmpresa}
                onChange={(e) => setNomeEmpresa(e.target.value)}
              />
              <div className="text-xs mt-1" style={{ color: "rgba(255,255,255,0.5)" }}>
                Esse é o nome que vai aparecer no topo do vale e do pedido de venda — coloque o nome pelo qual você é conhecido no CEASA, não um apelido de grupo.
              </div>
            </Field>
          )}
          <Field label="Código de Acesso">
            <TextInput
              placeholder="Ex: aguabranca"
              value={codigoAcesso}
              onChange={(e) => setCodigoAcesso(e.target.value)}
              autoCapitalize="none"
            />
            <div className="text-xs mt-1" style={{ color: "rgba(255,255,255,0.5)" }}>
              É só pra você entrar no sistema (como um usuário). Pode ser qualquer palavra — não aparece em nenhum documento.
            </div>
          </Field>
          {modo === "cadastro" && (
            <Field label="E-mail">
              <TextInput
                type="email"
                placeholder="seu@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoCapitalize="none"
              />
            </Field>
          )}
          <Field label="Senha">
            <TextInput
              type="password"
              placeholder={modo === "cadastro" ? "Mínimo 6 caracteres" : "••••••"}
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
            />
          </Field>
          {modo === "login" && (
            <button
              onClick={() => {
                setCodigoRecuperacao(codigoAcesso);
                setMostrarEsqueciSenha(true);
              }}
              className="text-xs font-bold mb-3 -mt-1"
              style={{ color: "rgba(255,255,255,0.6)" }}
            >
              Esqueci minha senha
            </button>
          )}

          {erro && (
            <div className="text-sm mb-3 p-2 rounded" style={{ background: "#4A1F1F", color: "#FF8080" }}>
              {erro}
            </div>
          )}
          {avisoCadastro && !erro && (
            <div className="text-sm mb-3 p-2 rounded" style={{ background: C.amberSoft, color: C.green900 }}>
              {avisoCadastro}
            </div>
          )}

          <PrimaryButton
            onClick={modo === "login" ? fazerLogin : fazerCadastro}
            icon={Shield}
            disabled={
              carregando ||
              !codigoAcesso.trim() ||
              !senha ||
              (modo === "cadastro" && (!nomeEmpresa.trim() || !email.trim()))
            }
          >
            {carregando ? "Aguarde…" : modo === "login" ? "Entrar" : "Criar Empresa e Entrar"}
          </PrimaryButton>
        </Card>

        {modo === "cadastro" && (
          <p className="text-xs text-center mt-4" style={{ color: "rgba(255,255,255,0.6)" }}>
            30 dias de teste grátis, sem cartão de crédito.
          </p>
        )}
      </div>
    </div>
  );
}

/* Cancelamento de compra/venda                                           */
/* Pedido cancelado NÃO é apagado: fica guardado com cancelada = true e   */
/* continua aparecendo nas listas "Minhas Compras"/"Minhas Vendas" com o  */
/* selo CANCELADA. Fora essas listas, o resto do app (estoque, contas,     */
/* requisição, conferência, folhas, relatórios, impressões, dashboard)     */
/* recebe só os pedidos ativos — como se o cancelado não existisse.        */
const naoCancelada = (r) => !(r && r.cancelada);
function somenteAtivas(tx) {
  return {
    ...tx,
    compras: (tx.compras || []).filter(naoCancelada),
    vendas: (tx.vendas || []).filter(naoCancelada),
  };
}
// O resto do app trabalha com a lista já sem os cancelados. Quando ele
// salva essa lista, os cancelados precisam voltar junto — senão o servidor
// (que apaga do banco o que não veio na lista) excluiria eles de verdade.
// Tabelas de transações que vão pro servidor (mesmas chaves do servidor).
const CHAVES_TRANSACOES_SYNC = [
  "compras", "vendas", "recebimentos", "pagamentos", "perdas", "despesas",
  "diasFinalizados", "diasFinalizadosVendas", "comissoesFechadas", "pedidosAumento", "pedidosDistribuidor",
];
// Foto do que está salvo no servidor: por tabela, id -> conteúdo da linha.
// Id de uma linha de transação. Em diasFinalizados (e diasFinalizadosVendas) a linha é a própria data (texto).
function idLinhaSync(r) {
  if (typeof r === "string") return r;
  return r && r.id ? r.id : null;
}
function fotoTransacoes(tx) {
  const foto = {};
  CHAVES_TRANSACOES_SYNC.forEach((k) => {
    foto[k] = new Map((tx?.[k] || []).filter((r) => idLinhaSync(r)).map((r) => [idLinhaSync(r), JSON.stringify(r)]));
  });
  return foto;
}
// Só o que mudou desde a foto: linhas novas ou alteradas, e ids que sumiram.
function calcularDeltaTransacoes(foto, tx) {
  const upserts = {};
  const deletes = {};
  CHAVES_TRANSACOES_SYNC.forEach((k) => {
    const anterior = foto?.[k] || new Map();
    const idsAtuais = new Set();
    const mudadas = [];
    (tx?.[k] || []).forEach((r) => {
      const id = idLinhaSync(r);
      if (!id) return;
      idsAtuais.add(id);
      if (anterior.get(id) !== JSON.stringify(r)) mudadas.push(r);
    });
    const apagadas = [...anterior.keys()].filter((id) => !idsAtuais.has(id));
    if (mudadas.length) upserts[k] = mudadas;
    if (apagadas.length) deletes[k] = apagadas;
  });
  return { upserts, deletes };
}
function temMudancaTransacoes(delta) {
  return Object.keys(delta.upserts).length > 0 || Object.keys(delta.deletes).length > 0;
}

function reincluirCanceladas(chaveJS, lista, todas) {
  if (chaveJS !== "compras" && chaveJS !== "vendas") return lista;
  const novaLista = lista || [];
  const ids = new Set(novaLista.map((r) => r.id));
  const canceladas = (todas[chaveJS] || []).filter((r) => r.cancelada && !ids.has(r.id));
  return canceladas.length ? [...novaLista, ...canceladas] : novaLista;
}

/* ---------------------------------------------------------------------- */
/* Main App                                                                */
/* ---------------------------------------------------------------------- */
export default function GacCeasaApp() {
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("dashboard");
  // Atalho do dashboard (+ Venda / + Compra) pode abrir a aba Registrar já no formulário certo.
  const [registrarTipoInicial, setRegistrarTipoInicial] = useState(null);
  const irParaTela = (aba, tipoInicial = null) => {
    setRegistrarTipoInicial(tipoInicial);
    setTab(aba);
  };
  const irParaRegistrar = (tipoInicial) => irParaTela("registrar", tipoInicial);
  const [cadastros, setCadastros] = useState(SEED_CADASTROS);
  // transacoesTodas = tudo, inclusive compras/vendas canceladas (só as listas
  // de Minhas Compras/Minhas Vendas usam). transacoes = só os pedidos ativos,
  // que é o que todo o resto do app enxerga.
  const [transacoesTodas, setTransacoes] = useState(SEED_TRANSACOES);
  const transacoesTodasRef = useRef(transacoesTodas);
  // Foto do que está salvo no servidor, por tabela: base pra mandar só o que mudou.
  const fotoSalvaRef = useRef(null);
  const filaSalvarRef = useRef(Promise.resolve());
  transacoesTodasRef.current = transacoesTodas;
  const transacoes = useMemo(() => somenteAtivas(transacoesTodas), [transacoesTodas]);
  const [toast, setToast] = useState(null);
  const [recibo, setRecibo] = useState(null); // { tipo: 'venda'|'compra', item } | null
  const [perfil, setPerfil] = useState(null); // { nome, funcao } | null
  const [abaVendedor, setAbaVendedor] = useState("estoque"); // "estoque" | "vender" | "entregas"
  const [erroCarregamento, setErroCarregamento] = useState(null);
  const [sessaoEmpresa, setSessaoEmpresa] = useState(null); // { accessToken, refreshToken, empresa } | null
  const [carregandoSessao, setCarregandoSessao] = useState(true);

  // ---- checa se já tem uma empresa logada guardada no aparelho ----
  useEffect(() => {
    try {
      const salvo = localStorage.getItem(SESSAO_EMPRESA_KEY);
      if (salvo) setSessaoEmpresa(JSON.parse(salvo));
    } catch (e) {
      /* sem sessão salva ainda */
    }
    setCarregandoSessao(false);
  }, []);

  const entrarNaEmpresa = (sessao, empresa) => {
    const nova = { accessToken: sessao.access_token, refreshToken: sessao.refresh_token, empresa };
    setSessaoEmpresa(nova);
    try {
      localStorage.setItem(SESSAO_EMPRESA_KEY, JSON.stringify(nova));
    } catch (e) {
      /* localStorage indisponível (modo anônimo etc) */
    }
  };

  const sairDaEmpresa = () => {
    setSessaoEmpresa(null);
    try {
      localStorage.removeItem(SESSAO_EMPRESA_KEY);
    } catch (e) {
      /* ok */
    }
  };

  // Pede um access_token novo pro Supabase usando o refresh_token guardado —
  // sem precisar a pessoa digitar a senha de novo. O access_token dura pouco
  // tempo (cerca de 1h); sem essa renovação automática, quem deixa o app
  // aberto o dia todo no pátio cai num "Sessão expirada" na primeira vez que
  // tenta salvar depois disso, e o que estava tentando registrar se perdia.
  const renovarTokenSessao = useCallback(async () => {
    if (!sessaoEmpresa?.refreshToken) return null;
    try {
      const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`;
      const r = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({ refresh_token: sessaoEmpresa.refreshToken }),
      });
      if (!r.ok) return null;
      const j = await r.json();
      if (!j.access_token) return null;
      const atualizada = {
        accessToken: j.access_token,
        refreshToken: j.refresh_token || sessaoEmpresa.refreshToken,
        empresa: sessaoEmpresa.empresa,
      };
      setSessaoEmpresa(atualizada);
      try {
        localStorage.setItem(SESSAO_EMPRESA_KEY, JSON.stringify(atualizada));
      } catch (e) {
        /* ok */
      }
      return atualizada;
    } catch (e) {
      return null;
    }
  }, [sessaoEmpresa]);

  // Chamada autenticada pra /api/dados-empresa: se voltar 401 (sessão
  // expirada), tenta renovar o token sozinha e refaz a chamada UMA vez com o
  // token novo, sem a pessoa perceber. Só desloga de verdade se a renovação
  // também falhar (refresh_token igualmente vencido/revogado).
  const fetchDadosEmpresa = useCallback(
    async (options, tokenForcado) => {
      const token = tokenForcado || sessaoEmpresa?.accessToken;
      // Timeout: sem ele, uma requisição travada prendia a fila de salvamento para sempre
      // e a tela de Finalizar ficava parada, sem nenhuma mensagem.
      const controle = new AbortController();
      const timer = setTimeout(() => controle.abort(), 25000);
      let res;
      try {
        res = await fetch("/api/dados-empresa", {
          ...options,
          signal: controle.signal,
          headers: { ...(options?.headers || {}), Authorization: `Bearer ${token}` },
        });
      } finally {
        clearTimeout(timer);
      }
      if (res.status === 401 && !tokenForcado) {
        const renovada = await renovarTokenSessao();
        if (renovada) {
          return fetchDadosEmpresa(options, renovada.accessToken);
        }
        sairDaEmpresa();
      }
      return res;
    },
    [sessaoEmpresa, renovarTokenSessao]
  );

  // Busca cadastros+transações no servidor e atualiza o estado local.
  // "silencioso=true" é usado pelas atualizações automáticas em segundo
  // plano (polling, volta de foco, volta de conexão): nesse modo, uma falha
  // passageira (ex.: sem internet por 2 segundos) não pinta o banner de erro
  // na tela — só a carga inicial (silencioso=false) mostra diagnóstico,
  // porque aí sim a pessoa fica sem conseguir usar o app.
  const carregarDados = useCallback(
    async (silencioso) => {
      if (!sessaoEmpresa) return;
      try {
        if (!sessaoEmpresa.accessToken) {
          if (!silencioso) {
            setErroCarregamento("DIAGNÓSTICO: sessaoEmpresa existe mas accessToken está vazio/undefined.");
          }
          return;
        }
        const res = await fetchDadosEmpresa({});
        const textoBruto = await res.text();
        let json = null;
        try {
          json = JSON.parse(textoBruto);
        } catch (erroParse) {
          if (!silencioso) {
            setErroCarregamento(
              `DIAGNÓSTICO: Status HTTP ${res.status}. Resposta não é JSON válido. Primeiros 300 caracteres da resposta: ${textoBruto.slice(0, 300)}`
            );
          }
          return;
        }
        if (json.ok) {
          const cad = { ...SEED_CADASTROS, ...json.cadastros, nomeEmpresa: sessaoEmpresa.empresa?.nomeEmpresa || "" };
          const tx = { ...SEED_TRANSACOES, ...json.transacoes };
          setCadastros(cad);
          setTransacoes(tx);
          fotoSalvaRef.current = fotoTransacoes(json.transacoes || {});
          if (silencioso) setErroCarregamento(null); // uma atualização automática que deu certo já limpa um erro antigo
        } else if (json.testeExpirado || json.mensalidadeVencida) {
          setErroCarregamento(json.erro);
          sairDaEmpresa();
        } else if (res.status === 401) {
          // sessão inválida/expirada — volta pra tela de login
          sairDaEmpresa();
        } else if (!silencioso) {
          setErroCarregamento(`DIAGNÓSTICO: Status HTTP ${res.status}. Erro: ${json.erro || "Erro desconhecido ao carregar dados."}`);
        }
      } catch (e) {
        if (!silencioso) {
          setErroCarregamento(`DIAGNÓSTICO (erro de JS antes de chegar no servidor): ${(e && e.name) || "?"} — ${(e && e.message) || String(e)}`);
        }
      }
    },
    // sairDaEmpresa não entra nas deps de propósito: é uma função simples
    // (só limpa sessão) redeclarada a cada render, e colocá-la aqui faria
    // carregarDados (e o polling que depende dela) reiniciar a cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sessaoEmpresa, fetchDadosEmpresa]
  );

  // ---- carga inicial (via API do servidor) + perfil do navegador ----
  useEffect(() => {
    if (!sessaoEmpresa) return;
    (async () => {
      await carregarDados(false);

      // perfil: privado por navegador/aparelho (quem sou eu aqui)
      let perfilSalvo = null;
      try {
        const salvo = localStorage.getItem(PERFIL_KEY);
        if (salvo) perfilSalvo = JSON.parse(salvo);
      } catch (e) {
        /* sem perfil salvo ainda */
      }

      setPerfil(perfilSalvo);
      setLoading(false);
    })();
    // Depende só do código da empresa (login/logout) — não do objeto
    // sessaoEmpresa inteiro, que muda de referência a cada renovação
    // automática de token e recarregaria tudo de novo sem necessidade.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessaoEmpresa?.empresa?.codigoAcesso]);

  // ---- atualização automática: sem isso, o que é feito num aparelho só ----
  // aparece nos outros depois de recarregar a página manualmente. Aqui o app
  // busca os dados de novo sozinho: de tempos em tempos (polling), e também
  // na hora em que a pessoa volta pra essa aba/app (ela pode ter ficado
  // minimizada horas) ou quando o aparelho recupera a conexão com a internet.
  // Não precisa ficar recarregando a página — só os dados são atualizados.
  useEffect(() => {
    if (!sessaoEmpresa) return;
    let emAndamento = false;
    const atualizar = () => {
      if (emAndamento) return;
      // Enquanto a pessoa está escolhendo uma data (seletor de data aberto),
      // não recarrega a tela: a re-renderização fecha o seletor sozinho.
      if (document.activeElement?.type === "date") return;
      emAndamento = true;
      carregarDados(true).finally(() => {
        emAndamento = false;
      });
    };
    const intervalo = setInterval(atualizar, 20000); // a cada 20s enquanto o app estiver aberto
    const aoVoltarFoco = () => {
      if (document.visibilityState === "visible") atualizar();
    };
    document.addEventListener("visibilitychange", aoVoltarFoco);
    window.addEventListener("focus", atualizar);
    window.addEventListener("online", atualizar);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", aoVoltarFoco);
      window.removeEventListener("focus", atualizar);
      window.removeEventListener("online", atualizar);
    };
  }, [sessaoEmpresa?.empresa?.codigoAcesso, carregarDados]);

  const persistCadastros = useCallback(
    async (next) => {
      setCadastros(next);
      try {
        const res = await fetchDadosEmpresa({
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "cadastros", data: next }),
        });
        const textoBruto = await res.text();
        let json = null;
        try {
          json = JSON.parse(textoBruto);
        } catch (erroParse) {
          setErroCarregamento(
            `DIAGNÓSTICO (salvar cadastros): Status HTTP ${res.status}. Resposta não é JSON. Primeiros 300 caracteres: ${textoBruto.slice(0, 300)}`
          );
          return;
        }
        if (!res.ok || !json || !json.ok) {
          setErroCarregamento(`DIAGNÓSTICO (salvar cadastros): HTTP ${res.status} — ${(json && json.erro) || "sem detalhe"}`);
        }
      } catch (e) {
        setErroCarregamento(`DIAGNÓSTICO (salvar cadastros, erro de JS): ${(e && e.name) || "?"} — ${(e && e.message) || String(e)}`);
      }
    },
    [fetchDadosEmpresa]
  );

  // Igual a persistCadastros, mas manda pro servidor só a lista que de fato
  // mudou (ex.: só "compradoresVendedores"), em vez do objeto "cadastros"
  // inteiro. Sem isso, qualquer tela que chamasse persistCadastros({...cadastros, X})
  // mandava de volta TODAS as outras listas (produtos, clientes, produtores,
  // equipe) do jeito que estavam na memória daquele aparelho/aba naquele
  // momento — e o servidor apaga do banco qualquer linha que não vier nessa
  // lista. Se alguém cadastrasse um Distribuidor num aparelho e, pouco
  // depois, uma ação qualquer em OUTRO aparelho/aba (com o cadastro ainda
  // desatualizado) disparasse persistCadastros, o nome novo era apagado
  // silenciosamente — mesmo padrão do bug já corrigido em persistTabelaTransacao.
  const persistTabelaCadastro = useCallback(
    async (chaveJS, arrayAtualizado) => {
      setCadastros((atual) => ({ ...atual, [chaveJS]: arrayAtualizado }));
      try {
        const res = await fetchDadosEmpresa({
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "cadastros", data: { [chaveJS]: arrayAtualizado } }),
        });
        const textoBruto = await res.text();
        let json = null;
        try {
          json = JSON.parse(textoBruto);
        } catch (erroParse) {
          setErroCarregamento(
            `DIAGNÓSTICO (salvar ${chaveJS}): Status HTTP ${res.status}. Resposta não é JSON. Primeiros 300 caracteres: ${textoBruto.slice(0, 300)}`
          );
          return;
        }
        if (!res.ok || !json || !json.ok) {
          setErroCarregamento(`DIAGNÓSTICO (salvar ${chaveJS}): HTTP ${res.status} — ${(json && json.erro) || "sem detalhe"}`);
        }
      } catch (e) {
        setErroCarregamento(`DIAGNÓSTICO (salvar ${chaveJS}, erro de JS): ${(e && e.name) || "?"} — ${(e && e.message) || String(e)}`);
      }
    },
    [fetchDadosEmpresa]
  );

  // Manda pro servidor só o que mudou desde a foto salva. Uma fila garante que
  // um salvamento só começa depois do anterior terminar. Se der erro, a foto
  // não avança: a próxima ação reenvia o que faltou.
  const agendarSalvarTransacoes = useCallback(
    (estado) => {
      filaSalvarRef.current = filaSalvarRef.current.then(async () => {
        const semFoto = !fotoSalvaRef.current;
        const delta = calcularDeltaTransacoes(fotoSalvaRef.current, estado);
        // Sem foto (carga inicial falhou), usa o envio completo de antes, por segurança.
        if (!semFoto && !temMudancaTransacoes(delta)) return;
        try {
          const res = await fetchDadosEmpresa({
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(semFoto ? { type: "transacoes", data: estado } : { type: "transacoes_delta", data: delta }),
          });
          const textoBruto = await res.text();
          let json = null;
          try {
            json = JSON.parse(textoBruto);
          } catch (erroParse) {
            setErroCarregamento(
              `DIAGNÓSTICO (salvar transacoes): Status HTTP ${res.status}. Resposta não é JSON. Primeiros 300 caracteres: ${textoBruto.slice(0, 300)}`
            );
            return;
          }
          if (!res.ok || !json || !json.ok) {
            setErroCarregamento(`DIAGNÓSTICO (salvar transacoes): HTTP ${res.status} — ${(json && json.erro) || "sem detalhe"}`);
            return;
          }
          fotoSalvaRef.current = fotoTransacoes(estado);
        } catch (e) {
          setErroCarregamento(`DIAGNÓSTICO (salvar transacoes, erro de JS): ${(e && e.name) || "?"} — ${(e && e.message) || String(e)}`);
        }
      });
      return filaSalvarRef.current;
    },
    [fetchDadosEmpresa]
  );

  const persistTransacoes = useCallback(
    async (nextRecebido) => {
      const todas = transacoesTodasRef.current;
      const next = { ...nextRecebido };
      if (next.compras) next.compras = reincluirCanceladas("compras", next.compras, todas);
      if (next.vendas) next.vendas = reincluirCanceladas("vendas", next.vendas, todas);
      transacoesTodasRef.current = next;
      setTransacoes(next);
      return agendarSalvarTransacoes(next);
    },
    [agendarSalvarTransacoes]
  );

  // Igual a persistTransacoes, mas manda pro servidor só a tabela que de fato
  // mudou (ex.: só "compras"), em vez do objeto "transacoes" inteiro. Isso
  // evita que uma ação pequena (confirmar 1 compra na Conferência) dispare
  // no servidor a "limpeza" de tabelas enormes que nem mudaram (ex.: vendas
  // com meses de histórico), o que estava causando timeout ("Gateway
  // Timeout" na limpeza de "vendas") mesmo em ações que não tocam em vendas.
  const persistTabelaTransacao = useCallback(
    async (chaveJS, arrayRecebido) => {
      const arrayAtualizado = reincluirCanceladas(chaveJS, arrayRecebido, transacoesTodasRef.current);
      transacoesTodasRef.current = { ...transacoesTodasRef.current, [chaveJS]: arrayAtualizado };
      setTransacoes((atual) => ({ ...atual, [chaveJS]: arrayAtualizado }));
      return agendarSalvarTransacoes(transacoesTodasRef.current);
    },
    [agendarSalvarTransacoes]
  );

  // Várias tabelas numa única ida ao servidor (ex.: compras + dias finalizados),
  // pra que a marcação do dia nunca fique pra trás da compra que ela fecha.
  const persistVariasTabelasTransacao = useCallback(
    async (mapa) => {
      const base = transacoesTodasRef.current;
      const novo = { ...base };
      const porChave = {};
      Object.entries(mapa).forEach(([chaveJS, arr]) => {
        novo[chaveJS] = reincluirCanceladas(chaveJS, arr, base);
        porChave[chaveJS] = novo[chaveJS];
      });
      transacoesTodasRef.current = novo;
      setTransacoes((atual) => ({ ...atual, ...porChave }));
      return agendarSalvarTransacoes(novo);
    },
    [agendarSalvarTransacoes]
  );

  // Reavalia o aviso de cobrança a cada minuto e ao voltar pro app, pra aparecer no dia 30 mesmo com o app aberto.
  const [agoraAviso, setAgoraAviso] = useState(() => Date.now());
  useEffect(() => {
    const atualizar = () => {
      // Mesmo motivo do polling acima: não re-renderiza enquanto um seletor de data está aberto.
      if (document.activeElement?.type === "date") return;
      setAgoraAviso(Date.now());
    };
    const timer = setInterval(atualizar, 60000);
    document.addEventListener("visibilitychange", atualizar);
    window.addEventListener("focus", atualizar);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", atualizar);
      window.removeEventListener("focus", atualizar);
    };
  }, []);

  const salvarPerfil = useCallback(
    async (novoPerfil) => {
      const nomeNorm = novoPerfil.nome.trim().toLowerCase();

      if (novoPerfil.funcao === "gestor") {
        const equipe = normalizarEquipe(cadastros.compradoresVendedores);
        const gestores = equipe.filter((e) => e.funcao === "gestor");
        const jaAutorizado = gestores.some((e) => e.nome.trim().toLowerCase() === nomeNorm);

        if (gestores.length === 0) {
          // ninguém cadastrado ainda como gestor: este nome vira a base da lista de autorizados
          await persistTabelaCadastro("compradoresVendedores", [
            ...equipe,
            { id: uid(), nome: novoPerfil.nome.trim(), funcao: "gestor", clientesIds: [] },
          ]);
        } else if (!jaAutorizado) {
          return {
            ok: false,
            message:
              "Seu nome não está na lista de Compradores/Vendedores autorizados. Peça pra alguém já cadastrado te adicionar em Contas → Gerenciar Acesso.",
          };
        }
      }

      if (novoPerfil.funcao === "vendedor") {
        // Vendedor precisa estar cadastrado em Contas → Gerenciar Acesso como "Vendedor".
        const equipe = normalizarEquipe(cadastros.compradoresVendedores);
        const jaAutorizado = equipe.some(
          (e) => e.funcao === "vendedor" && e.nome.trim().toLowerCase() === nomeNorm
        );
        if (!jaAutorizado) {
          return {
            ok: false,
            message:
              "Seu nome não está cadastrado como Vendedor. Peça pra quem administra te adicionar em Contas → Gerenciar Acesso.",
          };
        }
      }

      if (novoPerfil.funcao === "distribuidor") {
        // Distribuidor vê preço e valor de uma empresa específica, então
        // (diferente de Conferente/Entregador) precisa já estar cadastrado
        // e vinculado — não dá pra deixar qualquer nome entrar aqui.
        const equipe = normalizarEquipe(cadastros.compradoresVendedores);
        const jaAutorizado = equipe.some(
          (e) => e.funcao === "distribuidor" && e.nome.trim().toLowerCase() === nomeNorm
        );
        if (!jaAutorizado) {
          return {
            ok: false,
            message:
              "Seu nome não está cadastrado como Distribuidor. Peça pra quem administra te adicionar em Contas → Gerenciar Acesso.",
          };
        }
      }

      setPerfil(novoPerfil);
      let storageFalhou = false;
      try {
        localStorage.setItem(PERFIL_KEY, JSON.stringify(novoPerfil));
      } catch (e) {
        storageFalhou = true;
      }
      if (storageFalhou) {
        // Perfil funciona nesta sessão, mas não vai lembrar após fechar o navegador
        // (comum em modo anônimo/privado ou com armazenamento bloqueado).
        setTimeout(
          () =>
            showToast(
              "Atenção: não foi possível salvar o perfil neste aparelho. Você vai precisar escolher de novo ao reabrir."
            ),
          300
        );
      }
      return { ok: true };
    },
    [cadastros, persistTabelaCadastro]
  );

  const trocarPerfil = useCallback(async () => {
    setPerfil(null);
    try {
      localStorage.removeItem(PERFIL_KEY);
    } catch (e) {
      /* ignore */
    }
  }, []);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  /* ---------------- derived data ---------------- */
  const estoquePorProduto = useMemo(() => {
    return [...cadastros.produtos].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR")).map((p) => {
      // Só entra no saldo de estoque a compra marcada "Para Estoque".
      // Compra destinada direto a um cliente (rancho) não deve contar como entrada de estoque.
      const entradas = transacoes.compras
        .filter((c) => c.produto === p.nome && c.clienteDestino === "ESTOQUE")
        .reduce((s, c) => s + Number(c.quantidade), 0);
      const saidas = transacoes.vendas
        .filter((v) => v.produto === p.nome)
        .reduce((s, v) => s + Number(v.quantidade), 0);
      const perdas = (transacoes.perdas || [])
        .filter((pd) => pd.produto === p.nome)
        .reduce((s, pd) => s + Number(pd.quantidade), 0);
      const saldo = entradas - saidas - perdas;
      return { ...p, entradas, saidas, perdas, saldo };
    });
  }, [cadastros.produtos, transacoes.compras, transacoes.vendas, transacoes.perdas]);

  const contaClientes = useMemo(() => {
    return [...cadastros.clientes].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR")).map((cl) => {
      const debito = transacoes.vendas
        .filter((v) => v.clienteId === cl.id)
        .reduce((s, v) => s + Number(v.valorFinal ?? v.valorTotal), 0);
      const credito = pagamentosValidos(transacoes.recebimentos)
        .filter((r) => r.clienteId === cl.id)
        .reduce((s, r) => s + Number(r.valor), 0);
      const saldo = debito - credito;
      const acima = cl.limiteCredito > 0 && saldo > cl.limiteCredito;
      return { ...cl, saldo, acima };
    });
  }, [cadastros.clientes, transacoes.vendas, transacoes.recebimentos]);

  const contaProdutores = useMemo(() => {
    return [...cadastros.produtores].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR")).map((pr) => {
      const debito = transacoes.compras
        .filter((c) => c.produtorId === pr.id)
        .reduce((s, c) => s + Number(c.valorFinal ?? c.valorTotal), 0);
      const credito = pagamentosValidos(transacoes.pagamentos)
        .filter((p) => p.produtorId === pr.id)
        .reduce((s, p) => s + Number(p.valor), 0);
      const descontoPerdas = (transacoes.perdas || [])
        .filter((p) => p.produtorId === pr.id)
        .reduce((s, p) => s + Number(p.valorPerdido || 0), 0);
      const saldo = debito - descontoPerdas - credito;
      return { ...pr, saldo, pendente: saldo > 0 };
    });
  }, [cadastros.produtores, transacoes.compras, transacoes.pagamentos, transacoes.perdas]);

  const comissoesProdutores = useMemo(
    () => calcularComissoesProdutores(transacoes, cadastros),
    [transacoes.compras, transacoes.vendas, transacoes.comissoesFechadas, cadastros.produtores, cadastros.produtos]
  );

  const dashboard = useMemo(() => {
    const t = todayISO();
    const faturamentoHoje = transacoes.vendas
      .filter((v) => v.data === t)
      .reduce((s, v) => s + Number(v.valorTotal), 0);
    const comprasHoje = transacoes.compras
      .filter((c) => c.data === t)
      .reduce((s, c) => s + Number(c.valorTotal), 0);
    // Lucro = vendas de hoje menos o custo da mercadoria que saiu nelas
    // (mesma conta do Relatório de Vendas do dia).
    const lucroHoje = calcularLucroDoDia(transacoes, cadastros, t).lucro;
    const contasReceber = contaClientes.reduce((s, c) => s + Math.max(c.saldo, 0), 0);
    const estoqueBaixo = estoquePorProduto.filter((e) => e.saldo < e.estoqueMinimo).length;
    const perdaHoje = (transacoes.perdas || [])
      .filter((pd) => pd.data === t)
      .reduce((s, pd) => s + Number(pd.valorPerdido), 0);
    return { faturamentoHoje, comprasHoje, lucroHoje, contasReceber, estoqueBaixo, perdaHoje };
  }, [transacoes, cadastros.produtos, cadastros.produtores, contaClientes, estoquePorProduto]);

  /* ---------------- checa sessão de empresa antes de qualquer coisa ---------------- */
  if (carregandoSessao) {
    return (
      <div
        className="flex items-center justify-center"
        style={{ background: "linear-gradient(160deg, #173A26 0%, #0B2417 55%, #081C11 100%)", minHeight: 520 }}
      >
        <Loader2 className="animate-spin" size={28} style={{ color: C.ink }} />
      </div>
    );
  }

  if (!sessaoEmpresa) {
    return <EmpresaLoginView onEntrar={entrarNaEmpresa} />;
  }

  /* ---------------- loading splash ---------------- */
  if (loading) {
    return (
      <div
        className="flex items-center justify-center"
        style={{ background: "linear-gradient(160deg, #173A26 0%, #0B2417 55%, #081C11 100%)", minHeight: 520 }}
      >
        <div className="flex flex-col items-center gap-3" style={{ color: C.ink }}>
          <Loader2 className="animate-spin" size={28} />
          <div className="text-sm font-bold" style={{ fontFamily: displayFont }}>
            Carregando GAC CEASA…
          </div>
        </div>
      </div>
    );
  }

  const bannerErro = erroCarregamento ? (
    <div className="px-4 pt-3 mx-auto max-w-md lg:max-w-2xl">
      <Card style={{ background: C.rustSoft, borderColor: C.rust }}>
        <div className="text-xs font-bold mb-1" style={{ color: C.rust }}>
          Não conseguiu carregar os dados
        </div>
        <div
          className="text-xs"
          style={{ color: C.ink, fontFamily: monoFont, wordBreak: "break-word" }}
        >
          {erroCarregamento}
        </div>
      </Card>
    </div>
  ) : null;

  /* ---------------- perfil não cadastrado ainda ---------------- */
  if (!perfil) {
    return (
      <>
        {bannerErro}
        <CadastroPerfil onSalvar={salvarPerfil} />
      </>
    );
  }

  /* ---------------- recibo/pedido em modo impressão ---------------- */
  if (recibo) {
    if (recibo.tipo === "entrega") {
      return (
        <ReciboEntregaView
          item={recibo.item}
          transacoes={transacoes}
          cadastros={cadastros}
          onFechar={() => setRecibo(null)}
        />
      );
    }
    return (
      <ReciboView
        tipo={recibo.tipo}
        item={recibo.item}
        cadastros={cadastros}
        transacoes={transacoes}
        onFechar={() => setRecibo(null)}
      />
    );
  }

  /* ---------------- acesso: Vendedor (estoque, vendas e entregas, com edição) ---------------- */
  if (perfil.funcao === "vendedor") {
    const abasVendedor = [
      { id: "estoque", label: "Estoque" },
      { id: "vender", label: "Vender" },
      { id: "entregas", label: "Entregas" },
    ];
    return (
      <div
        className="mx-auto max-w-md lg:max-w-2xl flex flex-col"
        style={{
          background: "linear-gradient(160deg, #173A26 0%, #0B2417 55%, #081C11 100%)",
          minHeight: "100vh",
          boxShadow: "0 0 60px rgba(0,0,0,0.15)",
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        }}
      >
        {bannerErro}
        <PerfilHeader perfil={perfil} titulo="Vendedor" onTrocar={trocarPerfil} nomeEmpresa={cadastros.nomeEmpresa} />
        <nav className="grid grid-cols-3 gap-2 px-4 pt-3">
          {abasVendedor.map((a) => (
            <button
              key={a.id}
              onClick={() => setAbaVendedor(a.id)}
              className="rounded-lg px-3 py-2.5 text-sm font-bold"
              style={{
                background: abaVendedor === a.id ? C.green700 : C.cardAlt,
                color: abaVendedor === a.id ? "#fff" : C.ink,
                border: `1px solid ${abaVendedor === a.id ? C.green700 : C.line}`,
              }}
            >
              {a.label}
            </button>
          ))}
        </nav>
        <main className="flex-1 px-4 py-4 overflow-y-auto">
          {abaVendedor === "estoque" && (
            <EstoqueTab
              estoquePorProduto={estoquePorProduto}
              cadastros={cadastros}
              transacoes={transacoes}
              persistTransacoes={persistTransacoes}
              persistCadastros={persistCadastros}
              persistTabelaCadastro={persistTabelaCadastro}
              showToast={showToast}
            />
          )}
          {abaVendedor === "vender" && (
            <RegistrarTab
              tipoInicial="venda"
              cadastros={cadastros}
              transacoes={transacoes}
              transacoesTodas={transacoesTodas}
              persistCadastros={persistCadastros}
              persistTabelaCadastro={persistTabelaCadastro}
              persistTransacoes={persistTransacoes}
              persistTabelaTransacao={persistTabelaTransacao}
              persistVariasTabelasTransacao={persistVariasTabelasTransacao}
              showToast={showToast}
              setRecibo={setRecibo}
            />
          )}
          {abaVendedor === "entregas" && (
            <EntregasTab
              cadastros={cadastros}
              transacoes={transacoes}
              persistTransacoes={persistTransacoes}
              showToast={showToast}
              setRecibo={setRecibo}
            />
          )}
        </main>
        {toast && <ToastBanner toast={toast} />}
      </div>
    );
  }

  /* ---------------- acesso restrito: Conferente ---------------- */
  if (perfil.funcao === "conferente") {
    return (
      <div
        className="mx-auto max-w-md lg:max-w-2xl flex flex-col"
        style={{
          background: "linear-gradient(160deg, #173A26 0%, #0B2417 55%, #081C11 100%)",
          minHeight: "100vh",
          boxShadow: "0 0 60px rgba(0,0,0,0.15)",
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        }}
      >
        {bannerErro}
        <PerfilHeader perfil={perfil} titulo="Conferência de Compras" onTrocar={trocarPerfil} nomeEmpresa={cadastros.nomeEmpresa} />
        <main className="flex-1 px-4 py-4 overflow-y-auto">
          {/* Conferente só confere quantidade — sem acesso a impressão/PDF/valores extras */}
          <ConferenciaComprasTab
            cadastros={cadastros}
            transacoes={transacoes}
            persistTransacoes={persistTransacoes}
            persistTabelaTransacao={persistTabelaTransacao}
            persistVariasTabelasTransacao={persistVariasTabelasTransacao}
            showToast={showToast}
            soMeuNome={perfil.nome}
          />
          <div className="flex justify-center pt-6 pb-2">
            <a
              href="https://noticias.gacceasa.com.br"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold active:scale-95 transition-transform"
              style={{
                background: C.cardAlt,
                border: `1px solid ${C.line}`,
                color: C.ink,
                boxShadow: "0 4px 14px rgba(0,0,0,0.25)",
              }}
            >
              <Newspaper size={15} style={{ color: C.amber500 }} />
              Notícias e Cotações
            </a>
          </div>
        </main>
        {toast && <ToastBanner toast={toast} />}
      </div>
    );
  }

  /* ---------------- acesso restrito: Entregador ---------------- */
  if (perfil.funcao === "entregador") {
    return (
      <div
        className="mx-auto max-w-md lg:max-w-2xl flex flex-col"
        style={{
          background: "linear-gradient(160deg, #173A26 0%, #0B2417 55%, #081C11 100%)",
          minHeight: "100vh",
          boxShadow: "0 0 60px rgba(0,0,0,0.15)",
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        }}
      >
        {bannerErro}
        <PerfilHeader perfil={perfil} titulo="Minhas Entregas" onTrocar={trocarPerfil} nomeEmpresa={cadastros.nomeEmpresa} />
        <main className="flex-1 px-4 py-4 overflow-y-auto">
          {/* Entregador só vê pra onde a mercadoria vai — sem valores e sem impressão/PDF */}
          <EntregasTab
            cadastros={cadastros}
            transacoes={transacoes}
            persistTransacoes={persistTransacoes}
            showToast={showToast}
            soMeuNome={perfil.nome}
          />
          <div className="flex justify-center pt-6 pb-2">
            <a
              href="https://noticias.gacceasa.com.br"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold active:scale-95 transition-transform"
              style={{
                background: C.cardAlt,
                border: `1px solid ${C.line}`,
                color: C.ink,
                boxShadow: "0 4px 14px rgba(0,0,0,0.25)",
              }}
            >
              <Newspaper size={15} style={{ color: C.amber500 }} />
              Notícias e Cotações
            </a>
          </div>
        </main>
        {toast && <ToastBanner toast={toast} />}
      </div>
    );
  }

  /* ---------------- acesso restrito: Distribuidor ---------------- */
  if (perfil.funcao === "distribuidor") {
    return (
      <div
        className="mx-auto max-w-md lg:max-w-2xl flex flex-col"
        style={{
          background: "linear-gradient(160deg, #173A26 0%, #0B2417 55%, #081C11 100%)",
          minHeight: "100vh",
          boxShadow: "0 0 60px rgba(0,0,0,0.15)",
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        }}
      >
        {bannerErro}
        <PerfilHeader perfil={perfil} titulo="Meus Pedidos" onTrocar={trocarPerfil} nomeEmpresa={cadastros.nomeEmpresa} />
        <main className="flex-1 px-4 py-4 overflow-y-auto">
          {/* Distribuidor só visualiza os pedidos dele e pode solicitar aumento — sem editar/excluir nada */}
          <MeusPedidosDistribuidorTab
            cadastros={cadastros}
            transacoes={transacoes}
            persistTabelaTransacao={persistTabelaTransacao}
            showToast={showToast}
            soMeuNome={perfil.nome}
          />
          <div className="flex justify-center pt-6 pb-2">
            <a
              href="https://noticias.gacceasa.com.br"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold active:scale-95 transition-transform"
              style={{
                background: C.cardAlt,
                border: `1px solid ${C.line}`,
                color: C.ink,
                boxShadow: "0 4px 14px rgba(0,0,0,0.25)",
              }}
            >
              <Newspaper size={15} style={{ color: C.amber500 }} />
              Notícias e Cotações
            </a>
          </div>
        </main>
        {toast && <ToastBanner toast={toast} />}
      </div>
    );
  }

  /* ---------------- acesso completo: Comprador/Vendedor ---------------- */
  return (
    <div
      className="mx-auto max-w-md lg:max-w-2xl flex flex-col"
      style={{
        background: "linear-gradient(160deg, #173A26 0%, #0B2417 55%, #081C11 100%)",
        minHeight: "100vh",
        boxShadow: "0 0 60px rgba(0,0,0,0.15)",
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      }}
    >
      {bannerErro}
      {/* Header */}
      <PerfilHeader
        perfil={perfil}
        titulo={
          (tab === "dashboard" && "Hoje no Pátio") ||
          (tab === "registrar" && "Registrar Movimento") ||
          (tab === "estoque" && "Estoque") ||
          (tab === "conta" && "Conta Corrente") ||
          ""
        }
        onTrocar={trocarPerfil}
        nomeEmpresa={cadastros.nomeEmpresa}
        className={tab === "dashboard" ? "topo-dashboard" : ""}
      />

      {/* Content */}
      <main className="flex-1 px-4 py-4 pb-24 overflow-y-auto">
        {sessaoEmpresa?.empresa && ehDiaDeCobranca(sessaoEmpresa.empresa) && !avisoMensalidadeFechadoHoje(sessaoEmpresa.empresa.codigoAcesso) && (
          <AvisoMensalidade
            empresa={sessaoEmpresa.empresa}
            onJaPaguei={() => {
              fecharAvisoMensalidadeHoje(sessaoEmpresa.empresa.codigoAcesso);
              setAgoraAviso(Date.now());
            }}
          />
        )}
        {tab === "dashboard" && (
          <DashboardTab
            dashboard={dashboard}
            estoquePorProduto={estoquePorProduto}
            contaClientes={contaClientes}
            contaProdutores={contaProdutores}
            transacoes={transacoes}
            cadastros={cadastros}
            persistTabelaTransacao={persistTabelaTransacao}
            showToast={showToast}
            irParaRegistrar={irParaRegistrar}
            irParaTela={irParaTela}
          />
        )}
        {tab === "registrar" && (
          <RegistrarTab
            tipoInicial={registrarTipoInicial}
            cadastros={cadastros}
            transacoes={transacoes}
            transacoesTodas={transacoesTodas}
            persistCadastros={persistCadastros}
            persistTabelaCadastro={persistTabelaCadastro}
            persistTransacoes={persistTransacoes}
            persistTabelaTransacao={persistTabelaTransacao}
            persistVariasTabelasTransacao={persistVariasTabelasTransacao}
            showToast={showToast}
            setRecibo={setRecibo}
          />
        )}
        {tab === "estoque" && (
          <EstoqueTab
            estoquePorProduto={estoquePorProduto}
            cadastros={cadastros}
            transacoes={transacoes}
            persistTransacoes={persistTransacoes}
            persistCadastros={persistCadastros}
            persistTabelaCadastro={persistTabelaCadastro}
            showToast={showToast}
          />
        )}
        {tab === "conta" && (
          <ContaCorrenteTab
            contaClientes={contaClientes}
            contaProdutores={contaProdutores}
            comissoesProdutores={comissoesProdutores}
            transacoes={transacoes}
            cadastros={cadastros}
            persistCadastros={persistCadastros}
            persistTabelaCadastro={persistTabelaCadastro}
            persistTransacoes={persistTransacoes}
            persistTabelaTransacao={persistTabelaTransacao}
            showToast={showToast}
            setRecibo={setRecibo}
            sessaoEmpresa={sessaoEmpresa}
            sairDaEmpresa={sairDaEmpresa}
          />
        )}
        <div className="flex justify-center pt-6 pb-28">
          <a
            href="https://noticias.gacceasa.com.br"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold active:scale-95 transition-transform"
            style={{
              background: C.cardAlt,
              border: `1px solid ${C.line}`,
              color: C.ink,
              boxShadow: "0 4px 14px rgba(0,0,0,0.25)",
            }}
          >
            <Newspaper size={15} style={{ color: C.amber500 }} />
            Notícias e Cotações
          </a>
        </div>
      </main>

      {/* Toast */}
      {toast && (
        <div
          className="fixed left-1/2 -translate-x-1/2 bottom-24 px-4 py-2 rounded-full text-sm font-bold shadow-lg flex items-center gap-2 z-20"
          style={{ background: C.green700, color: "#fff" }}
        >
          <Check size={14} /> {toast}
        </div>
      )}

      {/* Bottom nav */}
      <nav
        className="fixed bottom-3 left-1/2 -translate-x-1/2 max-w-md lg:max-w-2xl flex rounded-2xl border"
        style={{
          width: "calc(100% - 24px)",
          background: "rgba(11,36,23,0.92)",
          borderColor: C.line,
          backdropFilter: "blur(8px)",
          boxShadow: "0 8px 24px rgba(0,0,0,0.4)",
        }}
      >
        <NavButton
          active={tab === "dashboard"}
          icon={LayoutGrid}
          label="Hoje"
          onClick={() => setTab("dashboard")}
        />
        <NavButton
          active={tab === "registrar"}
          icon={PlusCircle}
          label="Registrar"
          onClick={() => irParaRegistrar(null)}
        />
        <NavButton
          active={tab === "estoque"}
          icon={Package}
          label="Estoque"
          onClick={() => setTab("estoque")}
        />
        <NavButton
          active={tab === "conta"}
          icon={Wallet}
          label="Contas"
          onClick={() => setTab("conta")}
        />
      </nav>
    </div>
  );
}

function NavButton({ active, icon: Icon, label, onClick }) {
  return (
    <button
      onClick={onClick}
      className="relative flex-1 flex flex-col items-center gap-1 py-2"
      style={{ color: active ? C.amber500 : "#5F8270" }}
    >
      <span
        className="flex items-center justify-center rounded-xl transition-colors"
        style={{
          width: 40,
          height: 30,
          background: active ? "rgba(224,165,38,0.15)" : "transparent",
        }}
      >
        <Icon size={19} strokeWidth={active ? 2.5 : 2} />
      </span>
      <span
        className="text-xs font-bold uppercase tracking-wide"
        style={{ fontFamily: displayFont, fontWeight: 800 }}
      >
        {label}
      </span>
    </button>
  );
}

/* ---------------------------------------------------------------------- */
/* Dashboard Tab                                                          */
/* ---------------------------------------------------------------------- */
// Quanto já foi comprado de um pedido do Distribuidor. Compra lançada pelo
// botão "Lançar compra" do próprio pedido fica ligada a ele (pedidoId) e é
// só ela que conta. Pedido antigo, sem nenhuma compra ligada, continua
// batendo pelo jeito de antes: compras do dia pra mesma empresa com o mesmo
// nome de produto (que não estejam ligadas a outro pedido).
function situacaoPedidoDistribuidor(p, compras) {
  const norm = (x) => (x || "").trim().toLowerCase();
  const ligadas = (compras || []).filter((c) => c.pedidoId === p.id);
  const contadas = ligadas.length
    ? ligadas
    : (compras || []).filter(
        (c) => !c.pedidoId && c.clienteDestino === p.clienteId && c.data === p.data && norm(c.produto) === norm(p.produto)
      );
  const compradoQtd = contadas.reduce((s, c) => s + (Number(c.quantidade) || 0), 0);
  const pedida = Number(p.quantidade) || 0;
  const faltaQtd = Math.max(0, pedida - compradoQtd);
  const situacao = compradoQtd <= 0 ? "pendente" : compradoQtd < pedida ? "parcial" : "atendido";
  return { compradoQtd, faltaQtd, situacao, comprasDoPedido: contadas };
}

// Mini-formulário dentro do pedido: escolhe o produtor e o valor, e a compra
// é lançada sozinha pra empresa do Distribuidor, com o produto e a data do
// pedido. A quantidade já vem com o que falta — muda só se comprou menos.
function LancarCompraDoPedido({ pedido, faltaQtd, cadastros, transacoes, persistTabelaTransacao, showToast, onFechar }) {
  const produtores = (cadastros.produtores || [])
    .filter((p) => p.pagamento !== "COMISSAO") // comissão entra só no estoque
    .sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"));
  const [produtorId, setProdutorId] = useState("");
  // Produto já vem o do pedido, mas dá pra trocar — ex.: o Distribuidor pediu
  // "MAMÃO FORMOSA 18KG" (caixa) e o que é comprado de verdade é o
  // "MAMÃO FORMOSA KG" (quilo, com quantidade de caixas pra carga).
  const [produtoNome, setProdutoNome] = useState(pedido.produto);
  const [valorUnit, setValorUnit] = useState("");
  const [quantidade, setQuantidade] = useState(String(Number(faltaQtd.toFixed(3))));
  const [quantidadeCaixas, setQuantidadeCaixas] = useState("");
  const [salvando, setSalvando] = useState(false);

  const unidade = unidadeDoProduto(produtoNome, cadastros.produtos);
  const unidadePedido = unidadeDoProduto(pedido.produto, cadastros.produtos);
  const trocouUnidade = unidade !== unidadePedido;
  const precisaCaixas = unidade !== "CX";
  const produtosOrdenados = [...(cadastros.produtos || [])].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"));
  const qtd = Number(quantidade) || 0;
  const total = qtd * (Number(valorUnit) || 0);
  const produtor = produtores.find((p) => p.id === produtorId);
  const desconto = produtor?.temDescontoFundoRural ? total * 0.0163 : 0;

  const salvar = async () => {
    if (salvando) return;
    if (!produtorId) return showToast && showToast("Escolha o produtor");
    if (!(Number(valorUnit) > 0)) return showToast && showToast("Digite o valor");
    if (!(qtd > 0)) return showToast && showToast("Digite a quantidade");
    if (!trocouUnidade && qtd > faltaQtd + 0.0001 && !window.confirm(`Faltavam ${Number(faltaQtd.toFixed(3))} ${unidade} e você está comprando ${qtd}. Lançar mesmo assim?`)) return;
    if (precisaCaixas) {
      const aviso = avisoConversaoCaixa(produtoNome, quantidadeCaixas, cadastros.produtos);
      if (aviso) return showToast && showToast(aviso);
    }
    setSalvando(true);
    // Conferente fixo da empresa (Contas → Gerenciar Acesso), igual no formulário de compra.
    const conferente = normalizarEquipe(cadastros.compradoresVendedores).find(
      (e) => e.funcao === "conferente" && (e.clientesIds || []).includes(pedido.clienteId)
    );
    const nova = {
      id: uid(),
      data: pedido.data || todayISO(),
      produtorId,
      clienteDestino: pedido.clienteId,
      paraEstoque: false,
      produto: produtoNome,
      cargueiro: conferente?.nome || "",
      quantidade: qtd,
      quantidadeCaixas: precisaCaixas ? Number(quantidadeCaixas) || 0 : 0,
      valorUnit: Number(valorUnit),
      valorTotal: total,
      desconto,
      valorFinal: total - desconto,
      entregaConfirmada: false,
      quantidadeRecebida: null,
      divergencia: null,
      pedidoId: pedido.id,
    };
    await persistTabelaTransacao("compras", [nova, ...(transacoes.compras || [])]);
    setSalvando(false);
    showToast && showToast(qtd + 0.0001 < faltaQtd ? `Compra lançada · faltam ${Number((faltaQtd - qtd).toFixed(3))} ${unidade}` : "Compra lançada · pedido completo");
    onFechar();
  };

  return (
    <div className="mt-3 pt-3 flex flex-col gap-2" style={{ borderTop: `1px solid ${C.line}` }}>
      <Field label="Produto">
        <Select value={produtoNome} onChange={(e) => setProdutoNome(e.target.value)}>
          {produtosOrdenados.map((p) => (
            <option key={p.id} value={p.nome}>{p.nome} · {p.unidade || "CX"}</option>
          ))}
        </Select>
      </Field>
      {trocouUnidade && (
        <div className="text-[11px] p-2 rounded" style={{ background: C.amberSoft, color: C.ink }}>
          O pedido veio em {unidadePedido} e este produto é por {unidade}. Confira a quantidade em {unidade}
          {precisaCaixas ? " e preencha as caixas pra carga." : "."}
        </div>
      )}
      <Field label="Produtor">
        <Select value={produtorId} onChange={(e) => setProdutorId(e.target.value)}>
          <option value="">Escolha o produtor…</option>
          {produtores.map((p) => (
            <option key={p.id} value={p.id}>{p.nome}</option>
          ))}
        </Select>
      </Field>
      <div className={`grid ${precisaCaixas ? "grid-cols-3" : "grid-cols-2"} gap-2`}>
        <Field label={`Valor por ${unidade}`}>
          <TextInput type="number" inputMode="decimal" placeholder="0,00" value={valorUnit} onChange={(e) => setValorUnit(e.target.value)} />
        </Field>
        <Field label={`Qtd (${unidade})`}>
          <TextInput type="number" inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} />
        </Field>
        {precisaCaixas && (
          <Field label="Caixas">
            <TextInput type="number" inputMode="numeric" value={quantidadeCaixas} onChange={(e) => setQuantidadeCaixas(e.target.value)} />
          </Field>
        )}
      </div>
      {total > 0 && (
        <div className="text-xs" style={{ color: C.inkSoft, fontFamily: monoFont }}>
          Total {fmtMoney(total - desconto)}{desconto > 0 ? ` (com desconto fundo rural de ${fmtMoney(desconto)})` : ""}
        </div>
      )}
      <div className="flex gap-2">
        <div className="flex-1">
          <PrimaryButton onClick={salvar} disabled={salvando} icon={Check} tone="green">
            {salvando ? "Lançando…" : "Lançar compra"}
          </PrimaryButton>
        </div>
        <button onClick={onFechar} className="px-3 text-xs font-bold" style={{ color: C.inkSoft }}>Fechar</button>
      </div>
    </div>
  );
}

// Painel que sobe por baixo com a lista do que um card do dashboard conta.
function GavetaDashboard({ titulo, resumo, grupos, onFechar }) {
  const vazio = grupos.every((g) => g.itens.length === 0);
  return (
    <div className="fixed inset-0 z-50 flex items-end" style={{ background: "rgba(0,0,0,0.6)" }} onClick={onFechar}>
      <div
        className="w-full rounded-t-2xl p-4 overflow-y-auto"
        style={{ background: C.card, borderTop: `2px solid ${C.amber500}`, maxHeight: "78vh" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center mb-1">
          <div className="font-bold text-lg" style={{ fontFamily: displayFont, color: C.ink }}>{titulo}</div>
          <button onClick={onFechar} className="px-3 py-1.5 rounded-lg text-sm font-bold" style={{ background: C.cardAlt, color: C.ink }}>
            Fechar
          </button>
        </div>
        <div className="text-sm mb-3" style={{ color: C.amber500 }}>{resumo}</div>
        {vazio && <div className="text-sm" style={{ color: C.inkSoft }}>Nada lançado nesse dia.</div>}
        {grupos.map((g) => g.itens.length > 0 && (
          <div key={g.nome} className="mb-3">
            <div className="text-xs font-bold uppercase tracking-wide mb-1.5" style={{ color: C.inkSoft }}>{g.nome}</div>
            {g.itens.map((it, i) => (
              <div
                key={i}
                onClick={it.onClick}
                className={"flex justify-between items-center gap-3 p-3 rounded-xl mb-1.5" + (it.onClick ? " cursor-pointer" : "")}
                style={{ background: C.cardAlt, border: `1px solid ${C.line}` }}
              >
                <div className="min-w-0">
                  <div className="font-bold text-sm truncate" style={{ color: C.ink }}>{it.titulo}</div>
                  {it.sub && <div className="text-xs" style={{ color: C.inkSoft }}>{it.sub}</div>}
                </div>
                <div className="font-bold text-sm whitespace-nowrap" style={{ color: it.cor || C.amber500 }}>{it.valor}</div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function DashboardTab({ dashboard, estoquePorProduto, contaClientes, contaProdutores, transacoes, cadastros, persistTabelaTransacao, showToast, irParaRegistrar, irParaTela }) {
  const [dataSelecionada, setDataSelecionada] = useState(todayISO());
  // Listas agora abrem na gaveta ("Ver lista"), então começam fechadas.
  const [alertasAbertos, setAlertasAbertos] = useState(false);
  const [acoesFinAbertas, setAcoesFinAbertas] = useState(false);
  const [pedidosAbertos, setPedidosAbertos] = useState(false);
  // Pedidos do Distribuidor continua em cascata por empresa, com os botões de compra dentro.
  const [pedidosDistribuidorAbertos, setPedidosDistribuidorAbertos] = useState(true);
  const [pedidoLancandoId, setPedidoLancandoId] = useState(null);
  // Aba de cada empresa dentro de "Pedidos do Distribuidor". Sem escolha
  // ainda, abre sozinha a empresa que tem coisa pra comprar e deixa fechada
  // a que já está toda comprada.
  const [empresasPedidoAbertas, setEmpresasPedidoAbertas] = useState({});
  // Qual card foi tocado (abre a gaveta com a lista dele); null = nenhuma aberta.
  const [gaveta, setGaveta] = useState(null);

  // Calcula totais de CX para o dia selecionado
  const comprasDodia = transacoes.compras.filter((c) => c.data === dataSelecionada);
  const vendasDoDia = transacoes.vendas.filter((v) => v.data === dataSelecionada);
  
  const totalCxCompradas = comprasDodia.reduce(
    (s, c) => s + caixasEquivalentes(c, cadastros.produtos),
    0
  );
  const totalCxVendidas = vendasDoDia.reduce(
    (s, v) => s + caixasEquivalentes(v, cadastros.produtos),
    0
  );
  const alertas = estoquePorProduto.filter((e) => e.saldo < e.estoqueMinimo);
  const clientesAcima = contaClientes.filter((c) => c.acima);
  const produtoresPendentes = contaProdutores.filter((p) => p.pendente);
  const pedidosAumentoPendentes = (transacoes.pedidosAumento || [])
    .filter((p) => p.status === "pendente")
    .sort((a, b) => (b.criadoEm || "").localeCompare(a.criadoEm || ""));
  const nomeClienteDoPedido = (clienteId) => cadastros.clientes.find((c) => c.id === clienteId)?.nome || "—";

  const atenderPedidoAumento = async (pedidoId) => {
    const next = (transacoes.pedidosAumento || []).map((p) =>
      p.id === pedidoId ? { ...p, status: "atendida" } : p
    );
    await persistTabelaTransacao("pedidosAumento", next);
    showToast && showToast("Pedido marcado como atendido");
  };

  // Pedido do Distribuidor feito ANTES da compra (o que ele já pediu pra
  // aquele dia) — serve de checklist pra você olhar enquanto compra. O
  // "atendido" aqui não é marcado manualmente: é calculado sozinho
  // comparando com o que já foi lançado em compras pra empresa dele, no
  // mesmo dia, com o mesmo nome de produto.
  const norm = (s) => (s || "").trim().toLowerCase();
  // Pedido de dia anterior (ex.: feito no sábado pra segunda) continua aparecendo em "hoje" até a próxima
  // finalização da conferência. Se algum não for comprado, é removido à mão. Depois de finalizado, não carrega mais.
  // Dia finalizado = está na lista de dias OU alguma compra dele já foi fechada (fechadaEm),
  // que é gravada na mesma ação de finalizar. Assim o pedido não volta se a lista de dias falhar.
  const diasFinalizadosDist = [
    ...new Set([
      ...(transacoes.diasFinalizados || []),
      ...(transacoes.compras || []).map((c) => c.fechadaEm).filter(Boolean),
    ]),
  ];
  const pedidoAindaNaoFinalizado = (p) => !diasFinalizadosDist.some((d) => d >= p.data);
  const pedidosDistribuidorDoDia = (transacoes.pedidosDistribuidor || [])
    .filter(
      (p) =>
        p.data === dataSelecionada ||
        (dataSelecionada === todayISO() && p.data < dataSelecionada && pedidoAindaNaoFinalizado(p))
    )
    .map((p) => ({ ...p, ...situacaoPedidoDistribuidor(p, transacoes.compras) }))
    .sort((a, b) => (a.produto || "").localeCompare(b.produto || "", "pt-BR"));

  // Separa por empresa (cada uma vira uma aba): empresa com coisa em aberto
  // primeiro, depois em ordem alfabética.
  const pedidosPorEmpresa = Object.values(
    pedidosDistribuidorDoDia.reduce((acc, p) => {
      const k = p.clienteId || "—";
      if (!acc[k]) acc[k] = { clienteId: k, nome: nomeClienteDoPedido(p.clienteId), pedidos: [], distribuidores: [], emAberto: 0 };
      acc[k].pedidos.push(p);
      if (p.situacao !== "atendido") acc[k].emAberto += 1;
      if (p.distribuidorNome && !acc[k].distribuidores.includes(p.distribuidorNome)) acc[k].distribuidores.push(p.distribuidorNome);
      return acc;
    }, {})
  ).sort((a, b) => (b.emAberto > 0) - (a.emAberto > 0) || a.nome.localeCompare(b.nome, "pt-BR"));

  // Listas das gavetas: "hoje" para os cards de valor do dia; a data escolhida para os de CX.
  const hojeISO = todayISO();
  const vendasHoje = transacoes.vendas.filter((v) => v.data === hojeISO);
  const comprasHojeLista = transacoes.compras.filter((c) => c.data === hojeISO);
  const perdasHoje = (transacoes.perdas || []).filter((p) => p.data === hojeISO);
  const nomeProdutorDo = (id) => cadastros.produtores.find((p) => p.id === id)?.nome || "—";
  const nomeClienteDo = (id) => cadastros.clientes.find((c) => c.id === id)?.nome || "—";
  const unidadeDe = (produto) => unidadeDoProduto(produto, cadastros.produtos);
  const porGrupo = (lista, chaveDe, nomeDe, itemDe) => {
    const mapa = {};
    lista.forEach((x) => {
      const k = chaveDe(x);
      if (!mapa[k]) mapa[k] = { nome: nomeDe(k), itens: [] };
      mapa[k].itens.push(itemDe(x));
    });
    return Object.values(mapa);
  };
  const itemCompra = (c) => ({
    titulo: c.produto,
    sub: `${Number(c.quantidade)} ${unidadeDe(c.produto)}`,
    valor: fmtMoney(c.valorTotal),
  });
  const itemVenda = (v) => ({
    titulo: v.produto,
    sub: `${Number(v.quantidade)} ${unidadeDe(v.produto)}`,
    valor: fmtMoney(v.valorFinal ?? v.valorTotal),
  });
  const irEAfechar = (aba) => {
    setGaveta(null);
    irParaTela(aba);
  };

  const montarGaveta = (chave) => {
    switch (chave) {
      case "cx-compradas":
        return {
          titulo: "CX compradas",
          resumo: `${totalCxCompradas.toFixed(1).replace(/\.0$/, "")} CX em ${fmtDate(dataSelecionada)}`,
          grupos: porGrupo(comprasDodia, (c) => c.produtorId, nomeProdutorDo, itemCompra),
        };
      case "compras-valor":
        return {
          titulo: "Compras de hoje",
          resumo: `Total: ${fmtMoney(dashboard.comprasHoje)}`,
          grupos: porGrupo(comprasHojeLista, (c) => c.produtorId, nomeProdutorDo, itemCompra),
        };
      case "cx-vendidas":
        return {
          titulo: "CX vendidas",
          resumo: `${totalCxVendidas.toFixed(1).replace(/\.0$/, "")} CX em ${fmtDate(dataSelecionada)}`,
          grupos: porGrupo(vendasDoDia, (v) => v.clienteId, nomeClienteDo, itemVenda),
        };
      case "faturamento":
        return {
          titulo: "Faturamento de hoje",
          resumo: `Total: ${fmtMoney(dashboard.faturamentoHoje)}`,
          grupos: porGrupo(vendasHoje, (v) => v.clienteId, nomeClienteDo, (v) => ({
            titulo: v.produto,
            sub: `${Number(v.quantidade)} ${unidadeDe(v.produto)}`,
            valor: fmtMoney(v.valorTotal),
          })),
        };
      case "lucro": {
        const r = calcularLucroDoDia(transacoes, cadastros, hojeISO);
        return {
          titulo: "Lucro bruto de hoje",
          resumo: `Lucro: ${fmtMoney(dashboard.lucroHoje)}`,
          grupos: [
            {
              nome: "Por produto",
              itens: r.porProduto.map((g) => ({
                titulo: g.chave + (g.semCusto ? " ⚠️" : ""),
                sub: `vendido ${fmtMoney(g.valor)} · custo ${fmtMoney(g.custo)}`,
                valor: fmtMoney(g.lucro),
                cor: g.lucro >= 0 ? "#9fe04b" : "#ff8a6b",
              })),
            },
          ],
        };
      }
      case "receber":
        return {
          titulo: "A receber",
          resumo: `Total em aberto: ${fmtMoney(dashboard.contasReceber)}`,
          grupos: [
            {
              nome: "Clientes",
              itens: contaClientes
                .filter((c) => c.saldo > 0.009)
                .sort((a, b) => b.saldo - a.saldo)
                .map((c) => ({
                  titulo: c.nome,
                  sub: c.limiteCredito > 0 ? `limite ${fmtMoney(c.limiteCredito)}` : "",
                  valor: fmtMoney(c.saldo),
                  onClick: () => irEAfechar("conta"),
                })),
            },
          ],
        };
      case "perda":
        return {
          titulo: "Perdas de hoje",
          resumo: `Total: ${fmtMoney(dashboard.perdaHoje)}`,
          grupos: [
            {
              nome: "Perdas lançadas",
              itens: perdasHoje.map((p) => ({
                titulo: p.produto,
                sub: `${Number(p.quantidade)} ${p.motivo ? "· " + p.motivo : ""}`,
                valor: fmtMoney(p.valorPerdido),
                cor: "#ff8a6b",
              })),
            },
          ],
        };
      case "pedidos-aumento":
        return {
          titulo: "Pedidos de aumento",
          resumo: `${pedidosAumentoPendentes.length} pendente(s)`,
          grupos: [
            {
              nome: "Pendentes",
              itens: pedidosAumentoPendentes.map((p) => ({
                titulo: `${p.produto} · +${p.quantidadeExtra}`,
                sub: `${nomeClienteDoPedido(p.clienteId)} · ${p.distribuidorNome || ""} · ${fmtDate(p.data)}`,
                valor: "✓ atender",
                cor: "#9fe04b",
                onClick: () => {
                  setGaveta(null);
                  atenderPedidoAumento(p.id);
                },
              })),
            },
          ],
        };
      case "pedidos-distribuidor":
        return {
          titulo: "Pedidos do Distribuidor",
          resumo: `${pedidosDistribuidorDoDia.length} pedido(s) nesta data`,
          grupos: pedidosPorEmpresa.map((grupo) => ({
            nome: grupo.nome,
            itens: grupo.pedidos.map((p) => ({
              titulo: p.produto,
              sub: `${p.distribuidorNome || ""}`,
              valor: p.situacao === "atendido" ? "atendido" : "em aberto",
              cor: p.situacao === "atendido" ? "#9fe04b" : "#ff8a6b",
            })),
          })),
        };
      case "acoes":
        return {
          titulo: "Alertas de pagamento",
          resumo: `${clientesAcima.length} cliente(s) acima do limite · ${produtoresPendentes.length} produtor(es) a pagar`,
          grupos: [
            {
              nome: "Clientes acima do limite",
              itens: clientesAcima.map((c) => ({
                titulo: c.nome,
                sub: "cobrar",
                valor: fmtMoney(c.saldo),
                cor: "#ff8a6b",
                onClick: () => irEAfechar("conta"),
              })),
            },
            {
              nome: "Produtores a pagar",
              itens: produtoresPendentes.map((p) => ({
                titulo: p.nome,
                sub: "pagar",
                valor: fmtMoney(p.saldo),
                onClick: () => irEAfechar("conta"),
              })),
            },
          ],
        };
      case "alertas":
        return {
          titulo: "Alertas de estoque",
          resumo: `${alertas.length} produto(s) abaixo do mínimo`,
          grupos: [
            {
              nome: "Abaixo do mínimo",
              itens: alertas.map((a) => ({
                titulo: a.nome || a.produto || "—",
                sub: `saldo ${Number(a.saldo)} / mínimo ${Number(a.estoqueMinimo)}`,
                valor: "repor",
                cor: "#ff8a6b",
                onClick: () => irEAfechar("estoque"),
              })),
            },
          ],
        };
      default:
        return null;
    }
  };
  const gavetaAtual = gaveta ? montarGaveta(gaveta) : null;

  return (
    <div>
      {gavetaAtual && (
        <GavetaDashboard
          titulo={gavetaAtual.titulo}
          resumo={gavetaAtual.resumo}
          grupos={gavetaAtual.grupos}
          onFechar={() => setGaveta(null)}
        />
      )}
      {/* Filtro de Data */}
      <div className="mb-4">
        <Field label="📅 Selecione a Data">
          <TextInput 
            type="date" 
            value={dataSelecionada} 
            onChange={(e) => setDataSelecionada(e.target.value)}
            max={todayISO()}
          />
        </Field>
      </div>

      {/* Cards de CX Compradas e Vendidas */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <Card
          onClick={() => setGaveta("cx-compradas")}
          className="relative cursor-pointer"
          style={{ background: C.green700, borderLeft: "4px solid " + C.amber500 }}
        >
          <span className="absolute right-2.5 top-2 text-base font-bold opacity-80">›</span>
          <div className="text-xs" style={{ color: C.inkSoft }}>📦 CX COMPRADAS</div>
          <div className="text-2xl font-bold" style={{ color: C.amber500 }}>{totalCxCompradas.toFixed(1).replace(/\.0$/, "")}</div>
          <div className="text-xs" style={{ color: C.inkSoft }}>{fmtDate(dataSelecionada)}</div>
        </Card>
        
        <Card
          onClick={() => setGaveta("cx-vendidas")}
          className="relative cursor-pointer"
          style={{ background: C.green700, borderLeft: "4px solid " + C.amber500 }}
        >
          <span className="absolute right-2.5 top-2 text-base font-bold opacity-80">›</span>
          <div className="text-xs" style={{ color: C.inkSoft }}>🛒 CX VENDIDAS</div>
          <div className="text-2xl font-bold" style={{ color: C.amber500 }}>{totalCxVendidas.toFixed(1).replace(/\.0$/, "")}</div>
          <div className="text-xs" style={{ color: C.inkSoft }}>{fmtDate(dataSelecionada)}</div>
        </Card>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <CrateTag
          label="Faturamento Hoje"
          onClick={() => setGaveta("faturamento")}
          value={fmtMoney(dashboard.faturamentoHoje)}
          icon={TrendingUp}
        />
        <CrateTag
          label="Compras Hoje"
          onClick={() => setGaveta("compras-valor")}
          value={fmtMoney(dashboard.comprasHoje)}
          tone="green"
          icon={ShoppingCart}
        />
        <CrateTag
          label="Lucro Bruto Hoje"
          onClick={() => setGaveta("lucro")}
          value={fmtMoney(dashboard.lucroHoje)}
          icon={TrendingUp}
        />
        <CrateTag
          label="A Receber"
          onClick={() => setGaveta("receber")}
          value={fmtMoney(dashboard.contasReceber)}
          tone={dashboard.contasReceber > 0 ? "rust" : "green"}
          icon={Wallet}
        />
        <CrateTag
          label="Perda Hoje"
          onClick={() => setGaveta("perda")}
          value={fmtMoney(dashboard.perdaHoje)}
          tone={dashboard.perdaHoje > 0 ? "rust" : "green"}
          icon={TrendingDown}
        />
        {/* Atalhos para lançar uma venda ou compra nova, direto no formulário em Registrar */}
        <div className="flex flex-col gap-2">
          <button
            onClick={() => irParaRegistrar && irParaRegistrar("venda")}
            className="py-3 px-3 text-left rounded-xl"
            style={{ background: C.blue600, color: "#fff" }}
          >
            <div className="font-bold text-sm">+ Venda</div>
            <div className="text-xs opacity-80">lança venda nova</div>
          </button>
          <button
            onClick={() => irParaRegistrar && irParaRegistrar("compra")}
            className="py-3 px-3 text-left rounded-xl"
            style={{ background: C.green700, color: "#fff" }}
          >
            <div className="font-bold text-sm">+ Compra</div>
            <div className="text-xs opacity-80">lança compra nova</div>
          </button>
          <button
            onClick={() => irParaRegistrar && irParaRegistrar("avista")}
            className="py-3 px-3 text-left rounded-xl"
            style={{ background: C.amber500, color: "#1C1B18" }}
          >
            <div className="font-bold text-sm">🧾 + Venda à vista</div>
            <div className="text-xs opacity-80">venda sem cadastro, já paga</div>
          </button>
        </div>
      </div>

      <ListaCascata
        titulo="Alertas de estoque"
        icon={AlertTriangle}
        count={alertas.length}
        aberto={alertasAbertos}
        onToggle={() => setAlertasAbertos((v) => !v)}
        onAbrirLista={() => setGaveta("alertas")}
        vazio="Nenhum produto abaixo do estoque mínimo."
      >
        {alertas.map((a) => (
          <Card key={a.id} className="flex items-center justify-between">
            <div>
              <div className="font-bold text-sm">{a.nome}</div>
              <div className="text-xs" style={{ color: C.inkSoft }}>
                Saldo {a.saldo} / mínimo {a.estoqueMinimo} {a.unidade}
              </div>
            </div>
            <Badge tone="danger">repor</Badge>
          </Card>
        ))}
      </ListaCascata>

      {/* Pedido de aumento: removido da tela a pedido (os dados continuam salvos). */}
      {false && (
      <ListaCascata
        titulo="Pedidos de aumento (Distribuidor)"
        icon={ArrowUpCircle}
        count={pedidosAumentoPendentes.length}
        aberto={pedidosAbertos}
        onToggle={() => setPedidosAbertos((v) => !v)}
        onAbrirLista={() => setGaveta("pedidos-aumento")}
        vazio="Nenhum pedido de aumento pendente."
      >
        {pedidosAumentoPendentes.map((p) => (
          <Card key={p.id} className="flex items-center justify-between gap-3">
            <div>
              <div className="font-bold text-sm">{p.produto} · +{p.quantidadeExtra}</div>
              <div className="text-xs" style={{ color: C.inkSoft }}>
                {nomeClienteDoPedido(p.clienteId)} · {p.distribuidorNome} · {fmtDate(p.data)}
              </div>
              {p.observacao && (
                <div className="text-xs mt-0.5" style={{ color: C.inkSoft }}>"{p.observacao}"</div>
              )}
            </div>
            <button
              onClick={() => atenderPedidoAumento(p.id)}
              className="text-xs font-bold px-2.5 py-1.5 rounded-lg flex-shrink-0"
              style={{ background: C.green700, color: "#fff" }}
            >
              ✓ Atendido
            </button>
          </Card>
        ))}
      </ListaCascata>
      )}

      <ListaCascata
        titulo="Pedidos do Distribuidor"
        icon={ClipboardCheck}
        count={pedidosDistribuidorDoDia.filter((p) => p.situacao !== "atendido").length}
        total={pedidosDistribuidorDoDia.length}
        aberto={pedidosDistribuidorAbertos}
        onToggle={() => setPedidosDistribuidorAbertos((v) => !v)}
        vazio="Nenhum pedido de Distribuidor pra esta data."
      >
        {pedidosPorEmpresa.map((grupo) => {
          const aberta = empresasPedidoAbertas[grupo.clienteId] ?? grupo.emAberto > 0;
          return (
            <div key={grupo.clienteId} className="rounded-lg" style={{ border: `1px solid ${C.line}`, background: C.cardAlt }}>
              <button
                onClick={() => setEmpresasPedidoAbertas((m) => ({ ...m, [grupo.clienteId]: !aberta }))}
                className="w-full flex items-center justify-between gap-2 px-3 py-2.5"
              >
                <div className="text-left">
                  <div className="font-bold text-sm" style={{ color: C.blue600 }}>🏢 {grupo.nome}</div>
                  <div className="text-[11px]" style={{ color: C.inkSoft }}>
                    {grupo.pedidos.length} {grupo.pedidos.length === 1 ? "item" : "itens"}
                    {grupo.distribuidores.length > 0 && ` · ${grupo.distribuidores.join(", ")}`}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={grupo.emAberto === 0 ? "ok" : "danger"}>
                    {grupo.emAberto === 0 ? "tudo comprado" : `${grupo.emAberto} em aberto`}
                  </Badge>
                  <ChevronRight
                    size={18}
                    style={{ color: C.inkSoft, transform: aberta ? "rotate(90deg)" : "none", transition: "transform 0.15s" }}
                  />
                </div>
              </button>
              {aberta && (
                <div className="flex flex-col gap-2 px-2 pb-2">
                  {grupo.pedidos.map((p) => (
                <Card key={p.id}>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-sm">
                        {p.produto} · pediu {p.quantidade} {unidadeDoProduto(p.produto, cadastros.produtos)}
                        {p.situacao === "parcial" && ` · comprou ${Number(p.compradoQtd.toFixed(3))} · faltam ${Number(p.faltaQtd.toFixed(3))}`}
                      </div>
                      <div className="text-xs" style={{ color: C.inkSoft }}>
                        {p.distribuidorNome}
                      </div>
                      {p.observacao && (
                        <div className="text-xs mt-0.5" style={{ color: C.inkSoft }}>"{p.observacao}"</div>
                      )}
                      {p.comprasDoPedido.length > 0 && (
                        <div className="text-[11px] mt-1" style={{ color: C.inkSoft, fontFamily: monoFont }}>
                          {p.comprasDoPedido.map((c) => {
                            const prod = cadastros.produtores.find((x) => x.id === c.produtorId);
                            const un = unidadeDoProduto(c.produto, cadastros.produtos);
                            const cx = un !== "CX" && Number(c.quantidadeCaixas) > 0 ? ` (${c.quantidadeCaixas} CX)` : "";
                            const outroProduto = c.produto !== p.produto ? ` ${c.produto}` : "";
                            return `${prod?.nome || "—"}${outroProduto} ${Number(c.quantidade)} ${un}${cx} × ${fmtMoney(c.valorUnit)}`;
                          }).join(" · ")}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge tone={p.situacao === "atendido" ? "ok" : p.situacao === "parcial" ? "warn" : "danger"}>
                        {p.situacao === "atendido" ? "comprado" : p.situacao === "parcial" ? "parcial" : "falta comprar"}
                      </Badge>
                      {p.situacao !== "atendido" && pedidoLancandoId !== p.id && (
                        <button onClick={() => setPedidoLancandoId(p.id)} className="text-xs font-bold" style={{ color: C.amber500 }}>
                          🛒 Lançar compra
                        </button>
                      )}
                    </div>
                  </div>
                  {pedidoLancandoId === p.id && p.situacao !== "atendido" && (
                    <LancarCompraDoPedido
                      key={`${p.id}-${p.faltaQtd}`}
                      pedido={p}
                      faltaQtd={p.faltaQtd}
                      cadastros={cadastros}
                      transacoes={transacoes}
                      persistTabelaTransacao={persistTabelaTransacao}
                      showToast={showToast}
                      onFechar={() => setPedidoLancandoId(null)}
                    />
                  )}
                </Card>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </ListaCascata>

      {(clientesAcima.length > 0 || produtoresPendentes.length > 0) && (
        <ListaCascata
          titulo="Ações financeiras"
          icon={Landmark}
          count={clientesAcima.length + produtoresPendentes.length}
          aberto={acoesFinAbertas}
          onToggle={() => setAcoesFinAbertas((v) => !v)}
          onAbrirLista={() => setGaveta("acoes")}
          vazio="Nenhuma ação pendente."
        >
          {clientesAcima.map((c) => (
            <Card key={c.id} className="flex items-center justify-between">
              <div>
                <div className="font-bold text-sm">{c.nome}</div>
                <div className="text-xs" style={{ color: C.inkSoft }}>
                  Saldo devedor {fmtMoney(c.saldo)} — acima do limite
                </div>
              </div>
              <Badge tone="danger">cobrar</Badge>
            </Card>
          ))}
          {produtoresPendentes.map((p) => (
            <Card key={p.id} className="flex items-center justify-between">
              <div>
                <div className="font-bold text-sm">{p.nome}</div>
                <div className="text-xs" style={{ color: C.inkSoft }}>
                  A pagar {fmtMoney(p.saldo)}
                </div>
              </div>
              <Badge tone="warn">pagar</Badge>
            </Card>
          ))}
        </ListaCascata>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Registrar Tab                                                          */
/* ---------------------------------------------------------------------- */
const TIPOS_SECUNDARIOS = [
  { id: "entregas", label: "Entregas", icon: Truck, tone: "blue" },
  { id: "recebimento", label: "Recebi de Cliente", icon: HandCoins, tone: "blue" },
  { id: "pagamento", label: "Paguei Produtor", icon: Landmark, tone: "green" },
  { id: "conferencia", label: "Conferência Compras", icon: ClipboardCheck, tone: "green" },
];

// Bloco grande — usado pra Compra e Venda, os dois movimentos mais comuns.
// Só ícone (já existente no app) + gradiente de cor — nenhuma imagem nova,
// pra não pesar o app.
function BlocoGrandeMovimento({ label, sub, icon: Icon, corA, corB, onClick }) {
  return (
    <button
      onClick={onClick}
      className="relative rounded-2xl p-4 text-left overflow-hidden flex flex-col justify-between"
      style={{
        background: `linear-gradient(135deg, ${corA}, ${corB})`,
        minHeight: 132,
        boxShadow: "0 6px 18px rgba(0,0,0,0.3)",
      }}
    >
      <div
        className="flex items-center justify-center rounded-full mb-3"
        style={{ width: 44, height: 44, background: "rgba(255,255,255,0.2)" }}
      >
        <Icon size={22} color="#fff" strokeWidth={2.25} />
      </div>
      <div>
        <div className="text-lg font-extrabold text-white leading-tight" style={{ fontFamily: displayFont }}>
          {label}
        </div>
        <div className="text-xs text-white opacity-85 mt-0.5">{sub}</div>
      </div>
      <div
        className="absolute bottom-3 right-3 flex items-center justify-center rounded-full"
        style={{ width: 26, height: 26, background: "rgba(255,255,255,0.25)" }}
      >
        <ChevronRight size={16} color="#fff" />
      </div>
    </button>
  );
}

function RegistrarTab({ tipoInicial = null, cadastros, transacoes, transacoesTodas, persistCadastros, persistTabelaCadastro, persistTransacoes, persistTabelaTransacao, persistVariasTabelasTransacao, showToast, setRecibo }) {
  const avistaInicial = tipoInicial === "avista";
  const [tipo, setTipo] = useState(avistaInicial ? "venda" : tipoInicial); // null = menu inicial; "venda" / "compra" = abre o formulário direto

  if (!tipo) {
    return (
      <div>
        <div className="grid grid-cols-2 gap-3 mb-3">
          <BlocoGrandeMovimento
            label="Compras"
            sub="Produtos, produtores e fornecedores"
            icon={ArrowDownCircle}
            corA={C.green700}
            corB={C.green900}
            onClick={() => setTipo("compra")}
          />
          <BlocoGrandeMovimento
            label="Vendas"
            sub="Clientes, nota, vale e boleto"
            icon={ArrowUpCircle}
            corA={C.blue600}
            corB={C.green900}
            onClick={() => setTipo("venda")}
          />
          <BlocoGrandeMovimento
            label="Venda à vista"
            sub="Sem cadastro: digite o nome para o vale"
            icon={ArrowUpCircle}
            corA={C.amber500}
            corB={C.amber600}
            onClick={() => setTipo("avista")}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          {TIPOS_SECUNDARIOS.map((t) => {
            const cor = t.tone === "blue" ? C.blue600 : C.green700;
            return (
              <button
                key={t.id}
                onClick={() => setTipo(t.id)}
                className="flex flex-col items-center justify-center gap-1.5 rounded-xl py-4 px-2 text-center"
                style={{ background: C.cardAlt, border: `1px solid ${C.line}` }}
              >
                <t.icon size={20} style={{ color: cor }} />
                <span className="text-xs font-bold" style={{ color: C.ink, fontFamily: displayFont }}>
                  {t.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const tituloTela = {
    compra: "Compras",
    venda: "Vendas",
    avista: "Venda à vista",
    entregas: "Entregas",
    recebimento: "Recebi de Cliente",
    pagamento: "Paguei Produtor",
    conferencia: "Conferência Compras",
  }[tipo];

  return (
    <div>
      <button
        onClick={() => setTipo(null)}
        className="flex items-center gap-1 text-sm font-bold mb-3"
        style={{ color: C.inkSoft }}
      >
        <ChevronRight size={16} style={{ transform: "rotate(180deg)" }} />
        Voltar ao menu
      </button>
      <div className="text-xs uppercase tracking-widest font-bold mb-3" style={{ color: C.inkSoft }}>
        {tituloTela}
      </div>

      {tipo === "compra" && (
        <FormCompra
          cadastros={cadastros}
          transacoes={transacoes}
          transacoesTodas={transacoesTodas}
          persistCadastros={persistCadastros}
          persistTabelaCadastro={persistTabelaCadastro}
          persistTransacoes={persistTransacoes}
          showToast={showToast}
          setRecibo={setRecibo}
        />
      )}
      {(tipo === "venda" || tipo === "avista") && (
        <FormVenda
          avistaInicial={avistaInicial || tipo === "avista"}
          cadastros={cadastros}
          transacoes={transacoes}
          transacoesTodas={transacoesTodas}
          persistCadastros={persistCadastros}
          persistTabelaCadastro={persistTabelaCadastro}
          persistTransacoes={persistTransacoes}
          persistTabelaTransacao={persistTabelaTransacao}
          persistVariasTabelasTransacao={persistVariasTabelasTransacao}
          showToast={showToast}
          setRecibo={setRecibo}
        />
      )}
      {tipo === "recebimento" && (
        <FormRecebimento
          cadastros={cadastros}
          transacoes={transacoes}
          persistTransacoes={persistTransacoes}
          showToast={showToast}
        />
      )}
      {tipo === "pagamento" && (
        <FormPagamento
          cadastros={cadastros}
          transacoes={transacoes}
          persistTransacoes={persistTransacoes}
          showToast={showToast}
        />
      )}
      {tipo === "entregas" && (
        <EntregasTab
          cadastros={cadastros}
          transacoes={transacoes}
          persistTransacoes={persistTransacoes}
          showToast={showToast}
          setRecibo={setRecibo}
        />
      )}
      {tipo === "conferencia" && (
        <ConferenciaComprasTab
          cadastros={cadastros}
          transacoes={transacoes}
          persistTransacoes={persistTransacoes}
          persistTabelaTransacao={persistTabelaTransacao}
          persistVariasTabelasTransacao={persistVariasTabelasTransacao}
          showToast={showToast}
          setRecibo={setRecibo}
        />
      )}
    </div>
  );
}

function QuickAddInline({ placeholder, onAdd }) {
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState("");
  if (!open)
    return (
      <button
        onClick={() => setOpen(true)}
        className="text-xs font-bold mt-1"
        style={{ color: C.green700 }}
      >
        + Cadastrar novo
      </button>
    );
  return (
    <div className="flex gap-2 mt-2">
      <TextInput
        placeholder={placeholder}
        value={val}
        onChange={(e) => setVal(e.target.value)}
        autoFocus
      />
      <button
        className="px-3 rounded-lg font-bold text-sm"
        style={{ background: C.amber500, color: C.green900 }}
        onClick={() => {
          if (!val.trim()) return;
          onAdd(val.trim());
          setVal("");
          setOpen(false);
        }}
      >
        OK
      </button>
      <button onClick={() => setOpen(false)} style={{ color: C.inkSoft }}>
        <X size={18} />
      </button>
    </div>
  );
}

function QuickAddCliente({ onAdd, standalone = false }) {
  const [open, setOpen] = useState(standalone);
  const [nome, setNome] = useState("");
  const [cidade, setCidade] = useState("");
  const [limiteCredito, setLimiteCredito] = useState("");
  const [pagamento, setPagamento] = useState("BOLETO");
  const [temDescontoFundoRural, setTemDescontoFundoRural] = useState(false);

  const reset = () => {
    setNome("");
    setCidade("");
    setLimiteCredito("");
    setPagamento("BOLETO");
    setTemDescontoFundoRural(false);
  };

  if (!open)
    return (
      <button
        onClick={() => setOpen(true)}
        className="text-xs font-bold mt-1"
        style={{ color: C.green700 }}
      >
        + Cadastrar novo cliente
      </button>
    );

  return (
    <div
      className="mt-2 rounded-lg p-3"
      style={{ background: C.cardAlt, border: `1px solid ${C.line}` }}
    >
      <Field label="Nome do cliente">
        <TextInput
          placeholder="Ex: L.MOCCI"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          autoFocus
        />
      </Field>
      <Field label="Cidade">
        <TextInput
          placeholder="Ex: PALOTINA PR"
          value={cidade}
          onChange={(e) => setCidade(e.target.value)}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Limite de Crédito (R$)">
          <TextInput
            type="number"
            inputMode="decimal"
            placeholder="0,00"
            value={limiteCredito}
            onChange={(e) => setLimiteCredito(e.target.value)}
          />
        </Field>
        <Field label="Forma de Pagamento">
          <Select value={pagamento} onChange={(e) => setPagamento(e.target.value)}>
            <option value="BOLETO">Boleto</option>
            <option value="PIX">PIX</option>
            <option value="DINHEIRO">Dinheiro</option>
            <option value="OUTRO">Outro</option>
          </Select>
        </Field>
      </div>
      <div className="mb-3 p-2 rounded" style={{ background: C.amberSoft }}>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={temDescontoFundoRural}
            onChange={(e) => setTemDescontoFundoRural(e.target.checked)}
          />
          <span style={{ color: C.ink, fontSize: "14px" }}>📋 Aplica Desconto Fundo Rural (1.63%)?</span>
        </label>
      </div>
      <div className="flex gap-2 mt-1">
        <button
          className="flex-1 px-3 py-2.5 rounded-lg font-bold text-sm"
          style={{ background: C.amber500, color: C.green900 }}
          onClick={() => {
            if (!nome.trim()) return;
            onAdd({
              nome: nome.trim().toUpperCase(),
              cidade: cidade.trim().toUpperCase(),
              limiteCredito: Number(limiteCredito) || 0,
              pagamento,
              temDescontoFundoRural,
            });
            reset();
            if (!standalone) setOpen(false);
          }}
        >
          Salvar Cliente
        </button>
        {!standalone && (
          <button
            className="px-3 rounded-lg"
            style={{ color: C.inkSoft }}
            onClick={() => {
              reset();
              setOpen(false);
            }}
          >
            <X size={18} />
          </button>
        )}
      </div>
    </div>
  );
}

function QuickAddProduto({ onAdd }) {
  const [open, setOpen] = useState(false);
  const [nome, setNome] = useState("");
  const [unidade, setUnidade] = useState("CX");

  const reset = () => {
    setNome("");
    setUnidade("CX");
  };

  if (!open)
    return (
      <button
        onClick={() => setOpen(true)}
        className="text-xs font-bold mt-1"
        style={{ color: C.green700 }}
      >
        + Cadastrar novo
      </button>
    );

  return (
    <div className="mt-2 rounded-lg p-3" style={{ background: C.cardAlt, border: `1px solid ${C.line}` }}>
      <Field label="Nome do produto">
        <TextInput placeholder="Ex: MAMÃO FORMOSA" value={nome} onChange={(e) => setNome(e.target.value)} autoFocus />
      </Field>
      <Field label="Como é vendido/comprado?">
        <Select value={unidade} onChange={(e) => setUnidade(e.target.value)}>
          <option value="CX">Caixa (CX)</option>
          <option value="KG">Quilo (KG)</option>
          <option value="UN">Unidade (UN)</option>
        </Select>
        {unidade !== "CX" && (
          <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
            Na hora de registrar cada compra/venda desse produto, vai pedir também quantas caixas deu — já que o peso/quantidade por caixa varia.
          </div>
        )}
      </Field>
      <div className="flex gap-2 mt-1">
        <button
          className="flex-1 px-3 py-2.5 rounded-lg font-bold text-sm"
          style={{ background: C.amber500, color: C.green900 }}
          onClick={() => {
            if (!nome.trim()) return;
            onAdd({
              nome: nome.trim().toUpperCase(),
              unidade,
            });
            reset();
            setOpen(false);
          }}
        >
          Salvar Produto
        </button>
        <button
          className="px-3 rounded-lg"
          style={{ color: C.inkSoft }}
          onClick={() => {
            reset();
            setOpen(false);
          }}
        >
          <X size={18} />
        </button>
      </div>
    </div>
  );
}

function QuickAddProdutor({ onAdd, standalone = false }) {
  const [open, setOpen] = useState(standalone);
  const [nome, setNome] = useState("");
  const [cidade, setCidade] = useState("");
  const [telefone, setTelefone] = useState("");
  const [temCNPJ, setTemCNPJ] = useState(false);
  const [temDescontoFundoRural, setTemDescontoFundoRural] = useState(true);
  const [pagamento, setPagamento] = useState("DINHEIRO");
  const [chavePix, setChavePix] = useState("");
  const [comissaoPercentual, setComissaoPercentual] = useState("");

  const reset = () => {
    setNome("");
    setCidade("");
    setTelefone("");
    setTemCNPJ(false);
    setTemDescontoFundoRural(true);
    setPagamento("DINHEIRO");
    setChavePix("");
    setComissaoPercentual("");
  };

  if (!open)
    return (
      <button
        onClick={() => setOpen(true)}
        className="text-xs font-bold mt-1"
        style={{ color: C.green700 }}
      >
        + Cadastrar novo
      </button>
    );

  return (
    <Card>
      <div className="grid grid-cols-1 gap-3">
        <Field label="Nome do Produtor">
          <TextInput value={nome} onChange={(e) => setNome(e.target.value)} autoFocus placeholder="João" />
        </Field>
        <Field label="Cidade">
          <TextInput value={cidade} onChange={(e) => setCidade(e.target.value)} placeholder="Londrina PR" />
        </Field>
        <Field label="Telefone">
          <TextInput value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="44 99999-9999" />
        </Field>
        <div>
          <label className="flex items-center gap-2" style={{ cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={temCNPJ}
              onChange={(e) => setTemCNPJ(e.target.checked)}
              style={{ width: "16px", height: "16px", cursor: "pointer" }}
            />
            <span className="text-sm" style={{ color: C.ink }}>
              Tem CNPJ
            </span>
          </label>
          <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
            {temCNPJ ? "✓ Produtor pessoa jurídica" : "• Produtor pessoa física (CPF)"}
          </div>
        </div>
        <div>
          <label className="flex items-center gap-2" style={{ cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={temDescontoFundoRural}
              onChange={(e) => setTemDescontoFundoRural(e.target.checked)}
              style={{ width: "16px", height: "16px", cursor: "pointer" }}
            />
            <span className="text-sm" style={{ color: C.ink }}>
              Desconto Fundo Rural (1.63%)
            </span>
          </label>
          <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
            {temDescontoFundoRural ? "✓ Aplica desconto de 1.63%" : "• Sem desconto"}
          </div>
        </div>
        <Field label="Forma de Pagamento">
          <Select value={pagamento} onChange={(e) => setPagamento(e.target.value)}>
            <option value="BOLETO">Boleto</option>
            <option value="PIX">PIX</option>
            <option value="DINHEIRO">Dinheiro</option>
            <option value="COMISSAO">Comissão</option>
          </Select>
          <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
            {pagamento === "BOLETO"
              ? "• Boleto não gera vale de requisição na Finalização"
              : pagamento === "COMISSAO"
              ? "✓ Compra entra sem valor (só quantidade) — comissão é calculada em cima do que for vendido"
              : "✓ Gera vale de requisição na Finalização"}
          </div>
        </Field>
        {pagamento === "COMISSAO" && (
          <Field label="Comissão (%)">
            <TextInput
              type="number"
              inputMode="decimal"
              min="0"
              max="100"
              value={comissaoPercentual}
              onChange={(e) => setComissaoPercentual(e.target.value)}
              placeholder="Ex: 20"
            />
            <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
              Percentual pago a este produtor em cima do valor vendido do que ele trouxe.
            </div>
          </Field>
        )}
        {pagamento !== "BOLETO" && (
          <Field label="Chave Pix">
            <TextInput
              value={chavePix}
              onChange={(e) => setChavePix(e.target.value)}
              placeholder="CPF, CNPJ, e-mail, telefone ou chave aleatória"
            />
          </Field>
        )}
      </div>
      <div className="flex gap-2 mt-4">
        <button
          className="flex-1 px-3 py-2.5 rounded-lg font-bold text-sm"
          style={{ background: C.amber500, color: C.green900 }}
          onClick={() => {
            if (!nome.trim()) return;
            onAdd({
              nome: nome.trim().toUpperCase(),
              cidade: cidade.trim().toUpperCase(),
              telefone: telefone.trim(),
              temCNPJ,
              temDescontoFundoRural,
              pagamento,
              chavePix: chavePix.trim(),
              comissaoPercentual: Number(comissaoPercentual) || 0,
            });
            reset();
            if (!standalone) setOpen(false);
          }}
        >
          Salvar Produtor
        </button>
        {!standalone && (
          <button
            onClick={() => {
              reset();
              setOpen(false);
            }}
            style={{ color: C.inkSoft }}
          >
            <X size={18} />
          </button>
        )}
      </div>
    </Card>
  );
}

/* ====================================================================== */
/* Requisição Tab - Mostra compras por produtor com filtro de data       */
/* ====================================================================== */
// Calcula o último dia de um mês (28/29/30/31), dado um "YYYY-MM"
function ultimoDiaDoMes(anoMes) {
  const [ano, mes] = anoMes.split("-").map(Number);
  return new Date(ano, mes, 0).getDate(); // dia 0 do mês seguinte = último dia do mês atual
}

function nomeDoMes(anoMes) {
  const [ano, mes] = anoMes.split("-").map(Number);
  return new Date(ano, mes - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}

// Monta { clienteId: { nomeDia: totalCx, ... , totalMes: X } } — usado tanto na
// tela quanto no documento impresso, pra nunca dessincronizar os dois.
function agruparComprasPorClienteEDia(compras, anoMes, cadastros) {
  const [ano, mes] = anoMes.split("-").map(Number);
  const ultimoDia = ultimoDiaDoMes(anoMes);
  const doMes = compras.filter((c) => {
    if (c.clienteDestino === "ESTOQUE") return false; // comissão é só sobre compra pra cliente
    const [anoC, mesC] = (c.data || "").split("-").map(Number);
    return anoC === ano && mesC === mes;
  });

  const porCliente = {};
  doMes.forEach((c) => {
    if (!porCliente[c.clienteDestino]) porCliente[c.clienteDestino] = {};
    const dia = c.data; // "YYYY-MM-DD"
    const cx = caixasEquivalentes(c, cadastros.produtos);
    porCliente[c.clienteDestino][dia] = (porCliente[c.clienteDestino][dia] || 0) + cx;
  });

  return { porCliente, ultimoDia };
}

function gerarPDFRelatorioMensalCompras(compras, anoMes, cadastros, retornarHtml = false, perdas = []) {
  const { porCliente } = agruparComprasPorClienteEDia(compras, anoMes, cadastros);
  // Perdas descontadas do produtor nas compras deste mês, agrupadas pelo cliente da compra
  const compraPorId = new Map((compras || []).map((c) => [c.id, c]));
  const perdasPorCliente = {};
  (perdas || []).forEach((p) => {
    const c = p.compraId ? compraPorId.get(p.compraId) : null;
    if (!c || c.clienteDestino === "ESTOQUE" || !(c.data || "").startsWith(anoMes)) return;
    (perdasPorCliente[c.clienteDestino] = perdasPorCliente[c.clienteDestino] || []).push(p);
  });
  const clientesOrdenados = Object.keys(porCliente).sort((a, b) => {
    const nomeA = cadastros.clientes.find((c) => c.id === a)?.nome || a;
    const nomeB = cadastros.clientes.find((c) => c.id === b)?.nome || b;
    return nomeA.localeCompare(nomeB, "pt-BR");
  });

  if (clientesOrdenados.length === 0) {
    const htmlVazio = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Relatório Mensal de Compras</title><style>body{font-family:Arial;margin:0}${BARRA_IMPRESSAO_CSS}</style></head><body>${BARRA_IMPRESSAO_HTML}<div style="padding:20px"><h1>📅 Relatório Mensal de Compras — ${nomeDoMes(anoMes)}</h1><p>Nenhuma compra registrada nesse mês.</p></div></body></html>`;
    if (retornarHtml) return htmlVazio;
    abrirImpressao(htmlVazio, `Relatorio-Mensal-Compras-${anoMes}.html`);
    return;
  }

  // Uma página por cliente, com quebra de página entre elas, mas tudo dentro
  // de UM ÚNICO documento — assim abre numa aba só e imprime/salva como PDF
  // de uma vez, sem depender de várias janelas separadas.
  let paginas = "";
  clientesOrdenados.forEach((clienteId, idx) => {
    const cliente = cadastros.clientes.find((c) => c.id === clienteId);
    const dias = porCliente[clienteId];
    const diasOrdenados = Object.keys(dias).sort();
    let totalCliente = 0;
    const quebra = idx < clientesOrdenados.length - 1 ? "page-break-after:always;" : "";

    let pagina = `<div style="padding:20px;${quebra}"><h1>📅 Relatório Mensal de Compras — ${nomeDoMes(anoMes)}</h1><p>Fechado no último dia do mês, pra acerto de comissão.</p>`;
    pagina += `<div class="cliente-title">👤 ${cliente?.nome || clienteId}</div><table><tr><th>Data</th><th style="text-align:right">Caixas</th></tr>`;
    diasOrdenados.forEach((dia) => {
      const cx = dias[dia];
      totalCliente += cx;
      pagina += `<tr><td>${fmtDate(dia)}</td><td style="text-align:right">${cx.toFixed(1).replace(/\.0$/, "")} CX</td></tr>`;
    });
    pagina += `</table><div class="total-cliente">Total do mês — ${cliente?.nome || clienteId}: ${totalCliente.toFixed(1).replace(/\.0$/, "")} CX</div>`;
    const perdasCli = perdasPorCliente[clienteId] || [];
    if (perdasCli.length) {
      const totalPerdaCli = perdasCli.reduce((s, p) => s + (Number(p.quantidade) || 0), 0);
      pagina += `<table><tr><th>Perda descontada do produtor</th><th>Produto</th><th style="text-align:right">Caixas</th></tr>`;
      perdasCli.forEach((p) => {
        const qtd = (Number(p.quantidade) || 0).toFixed(1).replace(/\.0$/, "");
        pagina += `<tr><td>${fmtDate(p.data)}${p.motivo ? " · " + p.motivo : ""}</td><td>${p.produto || ""}</td><td style="text-align:right;color:#C0392B">-${qtd} CX</td></tr>`;
      });
      pagina += `</table><div class="total-cliente">Líquido do mês — ${cliente?.nome || clienteId}: ${(totalCliente - totalPerdaCli).toFixed(1).replace(/\.0$/, "")} CX (perdas: -${totalPerdaCli.toFixed(1).replace(/\.0$/, "")} CX)</div>`;
    }
    pagina += `</div>`;
    paginas += pagina;
  });

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Relatório Mensal de Compras — ${nomeDoMes(anoMes)}</title><style>body{font-family:Arial;margin:0}table{width:100%;border-collapse:collapse;margin-bottom:6px}th{background:#1E4A30;color:white;padding:8px;text-align:left}td{padding:6px 8px;border-bottom:1px solid #ddd}.cliente-title{background:#276642;color:white;padding:10px;margin:18px 0 8px 0;font-weight:bold;font-size:16px}.total-cliente{font-weight:bold;text-align:right;padding:8px;background:#F4F2EA}${BARRA_IMPRESSAO_CSS}</style></head><body>${BARRA_IMPRESSAO_HTML}${paginas}</body></html>`;
  if (retornarHtml) return html;
  abrirImpressao(html, `Relatorio-Mensal-Compras-${anoMes}.html`);
}

function RelatorioMensalComprasTab({ cadastros, transacoes }) {
  const [mesSelecionado, setMesSelecionado] = useState(todayISO().slice(0, 7)); // "YYYY-MM"

  const { porCliente } = agruparComprasPorClienteEDia(transacoes.compras, mesSelecionado, cadastros);
  const clientesOrdenados = Object.keys(porCliente).sort((a, b) => {
    const nomeA = cadastros.clientes.find((c) => c.id === a)?.nome || a;
    const nomeB = cadastros.clientes.find((c) => c.id === b)?.nome || b;
    return nomeA.localeCompare(nomeB, "pt-BR");
  });

  const totalGeral = clientesOrdenados.reduce((soma, clienteId) => {
    const totalCliente = Object.values(porCliente[clienteId]).reduce((s, cx) => s + cx, 0);
    return soma + totalCliente;
  }, 0);

  return (
    <div>
      <Field label="Mês">
        <input
          type="month"
          value={mesSelecionado}
          onChange={(e) => setMesSelecionado(e.target.value)}
          max={todayISO().slice(0, 7)}
          className="w-full px-3 py-2.5 rounded-lg text-sm"
          style={{ background: C.cardAlt, border: `1px solid ${C.line}`, color: C.ink }}
        />
      </Field>
      <p className="text-xs mb-4" style={{ color: C.inkSoft }}>
        Fecha sempre no último dia de {nomeDoMes(mesSelecionado)} — pra acerto de comissão por cliente.
      </p>

      {clientesOrdenados.length === 0 ? (
        <Card>
          <p className="text-sm" style={{ color: C.inkSoft }}>Nenhuma compra registrada nesse mês.</p>
        </Card>
      ) : (
        <>
          <Card style={{ marginBottom: 16, background: C.green700 }}>
            <div className="text-xs" style={{ color: C.inkSoft }}>Total Geral do Mês</div>
            <div className="text-2xl font-bold" style={{ color: C.amber500 }}>
              {totalGeral.toFixed(1).replace(/\.0$/, "")} CX
            </div>
          </Card>

          {clientesOrdenados.map((clienteId) => {
            const cliente = cadastros.clientes.find((c) => c.id === clienteId);
            const dias = porCliente[clienteId];
            const diasOrdenados = Object.keys(dias).sort();
            const totalCliente = Object.values(dias).reduce((s, cx) => s + cx, 0);

            return (
              <Card key={clienteId} style={{ marginBottom: 14 }}>
                <div className="flex items-center justify-between mb-2">
                  <div className="font-bold text-sm" style={{ color: C.blue600 }}>👤 {cliente?.nome || clienteId}</div>
                  <div className="text-sm font-bold" style={{ fontFamily: monoFont, color: C.green700 }}>
                    {totalCliente.toFixed(1).replace(/\.0$/, "")} CX
                  </div>
                </div>
                {diasOrdenados.map((dia) => (
                  <div key={dia} className="text-xs mb-1 flex justify-between" style={{ color: C.inkSoft }}>
                    <span>{fmtDate(dia)}</span>
                    <span style={{ fontFamily: monoFont }}>{dias[dia].toFixed(1).replace(/\.0$/, "")} CX</span>
                  </div>
                ))}
              </Card>
            );
          })}

          <BotaoGerarPdfHtml
            gerarHtml={() => gerarPDFRelatorioMensalCompras(transacoes.compras, mesSelecionado, cadastros, true, transacoes.perdas)}
            nomeArquivo={`Relatorio-Mensal-Compras-${mesSelecionado}.pdf`}
            chave={`mensal|${mesSelecionado}|${transacoes.compras.length}`}
          />
          <button
            onClick={() => gerarPDFRelatorioMensalCompras(transacoes.compras, mesSelecionado, cadastros, false, transacoes.perdas)}
            className="w-full px-4 py-3 rounded-lg font-bold text-sm mt-2"
            style={{ background: C.amber500, color: C.ink }}
          >
            🖨️ Imprimir Relatório Mensal (um arquivo por cliente)
          </button>
        </>
      )}
    </div>
  );
}

function RequisicaoTab({ cadastros, transacoes, setRecibo }) {
  const [dataSelecionada, setDataSelecionada] = useState(todayISO());

  // Cada compra vira automaticamente uma requisição: agrupada por cliente destino
  // e, dentro de cada cliente, um vale por fornecedor.
  // Só gera requisição/vale para produtor que NÃO recebe por boleto — quem
  // recebe por boleto não precisa de vale de compra (mesma regra já usada
  // em ConferenciaTab.finalizarConferencia antes de chamar gerarPDFVales).
  const comprasHoje = transacoes.compras.filter((c) => {
    if (!compraNoDiaOuPendente(c, dataSelecionada, transacoes.diasFinalizados) || c.clienteDestino === "ESTOQUE") return false;
    const produtor = cadastros.produtores.find((p) => p.id === c.produtorId);
    return !produtor?.pagamento || produtor.pagamento !== "BOLETO";
  });
  const clientesUnicos = [...new Set(comprasHoje.map((c) => c.clienteDestino))];

  return (
    <div>
      <Field label="Data">
        <TextInput type="date" value={dataSelecionada} onChange={(e) => setDataSelecionada(e.target.value)} />
      </Field>

      <SectionTitle icon={Package}>Requisições por Cliente</SectionTitle>

      {clientesUnicos.length === 0 ? (
        <Card><p className="text-sm" style={{ color: C.inkSoft }}>Nenhuma compra nesta data.</p></Card>
      ) : (
        <>
        {clientesUnicos.map((clienteId) => {
          const cliente = cadastros.clientes.find((c) => c.id === clienteId);
          const comprasCliente = comprasHoje.filter((c) => c.clienteDestino === clienteId);
          const produtoresUnicos = [...new Set(comprasCliente.map((c) => c.produtorId))];
          const totalClienteQtd = comprasCliente.reduce(
            (s, c) => s + caixasEquivalentes(c, cadastros.produtos),
            0
          );
          const totalClienteValor = comprasCliente.reduce((s, c) => s + Number(c.valorFinal || c.valorTotal), 0);

          return (
            <Card key={clienteId} style={{ marginBottom: 14 }}>
              <div className="flex items-center justify-between mb-1">
                <div className="font-bold text-sm" style={{ color: C.blue600 }}>👤 {cliente?.nome || clienteId}</div>
                <div className="text-xs" style={{ color: C.inkSoft, fontFamily: monoFont }}>
                  {totalClienteQtd.toFixed(1).replace(/\.0$/, "")} CX · {fmtMoney(totalClienteValor)}
                </div>
              </div>
              <button
                onClick={() => gerarPDFValesPorEmpresa(comprasCliente, dataSelecionada, cadastros)}
                className="text-xs font-bold mb-1"
                style={{ color: C.amber500 }}
              >
                🖨️ Imprimir Vales desta Empresa (só {cliente?.nome || clienteId})
              </button>
              <div className="flex flex-col gap-2 mt-2">
                {produtoresUnicos.map((produtorId) => {
                  const produtor = cadastros.produtores.find((p) => p.id === produtorId);
                  const comprasProdutor = comprasCliente.filter((c) => c.produtorId === produtorId);
                  const totalQtd = comprasProdutor.reduce(
                    (s, c) => s + caixasEquivalentes(c, cadastros.produtos),
                    0
                  );
                  const totalValor = comprasProdutor.reduce((s, c) => s + Number(c.valorFinal || c.valorTotal), 0);

                  return (
                    <div key={produtorId} className="rounded-lg p-2.5" style={{ background: C.cardAlt }}>
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="font-bold text-xs">{produtor?.nome || "—"}</div>
                        <div className="text-xs" style={{ fontFamily: monoFont, color: C.inkSoft }}>
                          {totalQtd.toFixed(1).replace(/\.0$/, "")} CX · {fmtMoney(totalValor)}
                        </div>
                      </div>
                      {comprasProdutor.map((c) => {
                        const unidadeItem = unidadeDoProduto(c.produto, cadastros.produtos);
                        const mostrarCx = unidadeItem !== "CX" && Number(c.quantidadeCaixas) > 0;
                        return (
                        <div key={c.id} className="text-xs mb-0.5 flex justify-between" style={{ color: C.inkSoft }}>
                          <span>{c.produto} - {c.quantidade} {unidadeItem}{mostrarCx && ` (${c.quantidadeCaixas} CX)`}</span>
                          <span style={{ fontFamily: monoFont }}>{fmtMoney(c.valorFinal || c.valorTotal)}</span>
                        </div>
                        );
                      })}
                      {setRecibo && (
                        <button
                          onClick={() => setRecibo({ tipo: "compra", item: comprasProdutor[0] })}
                          className="text-xs font-bold mt-1.5"
                          style={{ color: C.amber500 }}
                        >
                          🖨️ Ver vale deste fornecedor
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          );
        })}
        <button
          onClick={() => gerarPDFValesPorEmpresa(comprasHoje, dataSelecionada, cadastros)}
          className="w-full px-4 py-3 rounded-lg font-bold text-sm mt-2"
          style={{ background: C.amber500, color: C.ink }}
        >
          🖨️ Imprimir Vales do Dia (um arquivo por empresa)
        </button>
        <div className="text-xs mt-2" style={{ color: C.inkSoft }}>
          Abre um documento separado pra cada empresa (2 vales por folha dentro de cada um) — nunca junta
          vale de empresas diferentes no mesmo arquivo. Se o navegador bloquear alguma aba (vários popups de
          uma vez), ela baixa como arquivo em vez de abrir — é só abrir o arquivo baixado normalmente.
        </div>
        </>
      )}
    </div>
  );
}

/* GERADOR DE PDF - FOLHA PEDIDO */
function gerarPDFFolhaPedido(compras, dataSelecionada, cadastros) {
  const porCliente = {};
  compras.forEach(c => {
    if (!porCliente[c.clienteDestino]) porCliente[c.clienteDestino] = [];
    porCliente[c.clienteDestino].push(c);
  });

  let html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Folha de Pedido</title><style>body{font-family:Arial;margin:20px}table{width:100%;border-collapse:collapse}th{background:#1E4A30;color:white;padding:10px}td{padding:8px;border-bottom:1px solid #ddd}.cliente-title{background:#276642;color:white;padding:8px;margin:10px 0 10px 0;font-weight:bold}.total{font-weight:bold;text-align:right;padding:10px}.total-geral{font-weight:bold;text-align:right;padding:14px;font-size:16px;border-top:3px solid #1E4A30;margin-top:20px}${BARRA_IMPRESSAO_CSS}</style></head><body>${BARRA_IMPRESSAO_HTML}<h1>📋 FOLHA DE PEDIDO</h1><p>Data: ${new Date(dataSelecionada+'T00:00:00').toLocaleDateString('pt-BR')}</p>`;

  let totalGeral = 0;
  let totalGeralCx = 0;
  Object.entries(porCliente).forEach(([clienteId, itens]) => {
    const cliente = cadastros.clientes.find(c => c.id === clienteId);
    const itensOrdenados = [...itens].sort((a, b) => a.produto.localeCompare(b.produto));
    html += `<div class="cliente-title">👤 ${cliente?.nome || clienteId}</div><table><tr><th>Produto</th><th>Produtor</th><th>Qtd</th><th>≈CX</th><th>V.Unit</th><th>Total</th></tr>`;
    let total = 0;
    let totalCx = 0;
    itensOrdenados.forEach(item => {
      const prod = cadastros.produtores.find(p => p.id === item.produtorId);
      const valor = item.valorFinal || item.valorTotal;
      const unidade = unidadeDoProduto(item.produto, cadastros.produtos);
      const cx = caixasEquivalentes(item, cadastros.produtos);
      total += valor;
      totalCx += cx;
      html += `<tr><td>${item.produto}</td><td>${prod?.nome || '—'}</td><td>${item.quantidade} ${unidade}</td><td>${cx.toFixed(1).replace(/\.0$/, '')}</td><td>R$ ${(item.valorUnit||0).toFixed(2)}</td><td>R$ ${valor.toFixed(2)}</td></tr>`;
    });
    totalGeral += total;
    totalGeralCx += totalCx;
    html += `</table><div class="total">Total: ${totalCx.toFixed(1).replace(/\.0$/, '')} CX · R$ ${total.toFixed(2)}</div>`;
  });

  if (Object.keys(porCliente).length > 1) {
    html += `<div class="total-geral">Total Geral (todos os clientes): ${totalGeralCx.toFixed(1).replace(/\.0$/, '')} CX · R$ ${totalGeral.toFixed(2)}</div>`;
  }

  html += `<p style="margin-top:40px;border-top:2px solid #1E4A30;padding-top:20px">☐ Conferido | ☐ Divergência</p></body></html>`;
  abrirImpressao(html, `Folha-Pedido-${dataSelecionada}.html`);
}

/* GERADOR DE PDF - FOLHA CARGA */
function gerarPDFFolhaCarga(compras, dataSelecionada, cadastros) {
  const porCliente = {};
  compras.forEach(c => {
    if (!porCliente[c.clienteDestino]) porCliente[c.clienteDestino] = [];
    porCliente[c.clienteDestino].push(c);
  });

  let html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Folha de Carga</title><style>body{font-family:Arial;margin:20px}table{width:100%;border-collapse:collapse}th{background:#1E4A30;color:white;padding:10px}td{padding:8px;border-bottom:1px solid #ddd}.cliente-title{background:#276642;color:white;padding:8px;margin:10px 0 10px 0;font-weight:bold}.total{font-weight:bold;text-align:right;padding:10px}${BARRA_IMPRESSAO_CSS}</style></head><body>${BARRA_IMPRESSAO_HTML}<h1>📦 FOLHA DE CARGA</h1><p>Data: ${new Date(dataSelecionada+'T00:00:00').toLocaleDateString('pt-BR')}</p>`;

  Object.entries(porCliente).forEach(([clienteId, itens]) => {
    const cliente = cadastros.clientes.find(c => c.id === clienteId);
    const itensOrdenados = [...itens].sort((a, b) => a.produto.localeCompare(b.produto));
    html += `<div class="cliente-title">👤 ${cliente?.nome || clienteId}</div><table><tr><th>Produto</th><th>Produtor</th><th>Qtd</th><th>≈CX</th></tr>`;
    let totalCx = 0;
    itensOrdenados.forEach(item => {
      const prod = cadastros.produtores.find(p => p.id === item.produtorId);
      const unidade = unidadeDoProduto(item.produto, cadastros.produtos);
      const cx = caixasEquivalentes(item, cadastros.produtos);
      totalCx += cx;
      html += `<tr><td>${item.produto}</td><td>${prod?.nome || '—'}</td><td>${item.quantidade} ${unidade}</td><td>${cx.toFixed(1).replace(/\.0$/, '')}</td></tr>`;
    });
    html += `</table><div class="total">Total: ${totalCx.toFixed(1).replace(/\.0$/, '')} CX</div>`;
  });

  html += `<p style="margin-top:40px;border-top:2px solid #1E4A30;padding-top:20px">☐ Conferido | ☐ Divergência</p></body></html>`;
  abrirImpressao(html, `Folha-Carga-${dataSelecionada}.html`);
}

/* GERADOR DE PDF - VALES */
// Um vale = uma empresa + um dia. Dentro dele, cada linha leva o seu fornecedor.
function fornecedoresDoGrupo(itens, cadastros) {
  const ids = [...new Set(itens.map((i) => i.produtorId))];
  return ids.map((id) => cadastros.produtores.find((p) => p.id === id)).filter(Boolean);
}
const nomeFornecedor = (id, cadastros) => cadastros.produtores.find((p) => p.id === id)?.nome || "—";
// Desconto fundo rural é por fornecedor: soma só o que vem de quem tem o desconto.
function descontoDoGrupo(itens, cadastros) {
  return itens.reduce((soma, i) => {
    const p = cadastros.produtores.find((x) => x.id === i.produtorId);
    return soma + (p?.temDescontoFundoRural ? Number(i.valorTotal) * 0.0163 : 0);
  }, 0);
}
function blocoFornecedorA4(p) {
  return `<div style="margin-bottom:10px;">
        <div style="font-size:9px;text-transform:uppercase;font-weight:bold;color:#6E6650;">Fornecedor</div>
        <div style="font-size:14px;font-weight:bold;">${p.nome || "—"}</div>
        ${p.cidade ? `<div style="font-size:11px;color:#6E6650;">${p.cidade}</div>` : ""}
        ${p.telefone ? `<div style="font-size:11px;color:#6E6650;">Tel: ${p.telefone}</div>` : ""}
      </div>
      ${
        p.pagamento
          ? `<div style="background:#EDEAE0;border-radius:8px;padding:12px;margin-bottom:16px;">
          <div style="font-size:11px;text-transform:uppercase;font-weight:bold;color:#6E6650;">Forma de Pagamento</div>
          <div style="font-size:15px;font-weight:bold;color:#1F4A30;">${p.pagamento}</div>
          ${p.pagamento !== "BOLETO" && p.chavePix ? `<div style="font-size:14px;margin-top:4px;color:#1F4A30;"><b>Chave Pix:</b> ${p.chavePix}</div>` : ""}
        </div>`
          : ""
      }`;
}
function blocoFornecedorTermico(p) {
  return `<div style="margin-bottom:4px;">
        <div style="font-size:10px;text-transform:uppercase;font-weight:bold;">Fornecedor</div>
        <div style="font-size:13px;font-weight:bold;">${p.nome || "—"}</div>
        ${p.cidade ? `<div style="font-size:11px;">${p.cidade}</div>` : ""}
        ${p.telefone ? `<div style="font-size:11px;">Tel: ${p.telefone}</div>` : ""}
      </div>
      ${
        p.pagamento
          ? `<div style="border-top:1px dashed #000;margin:6px 0;"></div>
         <div style="margin-bottom:4px;">
           <div style="font-size:10px;text-transform:uppercase;font-weight:bold;">Forma de Pagamento</div>
           <div style="font-size:13px;font-weight:bold;">${p.pagamento}</div>
           ${p.pagamento !== "BOLETO" && p.chavePix ? `<div style="font-size:11px;margin-top:2px;"><b>Chave Pix:</b> ${p.chavePix}</div>` : ""}
         </div>`
          : ""
      }`;
}
// Datas das compras do vale (dd/mm/aaaa), para mostrar no próprio vale
function datasCompraDoGrupo(itensGrupo) {
  return [...new Set(itensGrupo.map((c) => c.data))]
    .sort()
    .map((d) => new Date(d + "T00:00:00").toLocaleDateString("pt-BR"))
    .join(", ");
}

function montarCorpoVale(itensGrupo, dataSelecionada, cadastros, quebraPagina) {
  const primeiro = itensGrupo[0];
  const produtor = cadastros.produtores.find((p) => p.id === primeiro.produtorId);
  const fornecedores = fornecedoresDoGrupo(itensGrupo, cadastros);
  const cliente = cadastros.clientes.find((c) => c.id === primeiro.clienteDestino);
  const itensOrdenados = [...itensGrupo].sort((a, b) => a.produto.localeCompare(b.produto, "pt-BR"));

  const subtotal = itensGrupo.reduce((s, c) => s + Number(c.valorTotal), 0);
  const desconto = descontoDoGrupo(itensGrupo, cadastros);
  const total = subtotal - desconto;
  const totalCx = itensGrupo.reduce((s, c) => s + caixasEquivalentes(c, cadastros.produtos), 0);

  const linhasTabela = itensOrdenados
    .map(
      (i) => {
        const unidade = unidadeDoProduto(i.produto, cadastros.produtos);
        const mostrarCaixas = unidade !== "CX" && Number(i.quantidadeCaixas) > 0;
        const qtdExibida = mostrarCaixas
          ? `${i.quantidade} ${unidade} (${i.quantidadeCaixas} CX)`
          : `${i.quantidade} ${unidade}`;
        return `
    <tr>
      <td style="padding:8px;border-bottom:1px solid #D8CBA0;">${i.produto}${fornecedores.length > 1 ? `<div style="font-size:9px;color:#6E6650;">${nomeFornecedor(i.produtorId, cadastros)}</div>` : ""}</td>
      <td style="padding:8px;border-bottom:1px solid #D8CBA0;text-align:right;">${qtdExibida}</td>
      <td style="padding:8px;border-bottom:1px solid #D8CBA0;text-align:right;">R$ ${(i.valorUnit || 0).toFixed(2)}</td>
      <td style="padding:8px;border-bottom:1px solid #D8CBA0;text-align:right;font-weight:bold;">R$ ${Number(i.valorTotal).toFixed(2)}</td>
    </tr>`;
      }
    )
    .join("");

  const boxPagamento =
    produtor && produtor.pagamento
      ? `<div style="background:#EDEAE0;border-radius:8px;padding:12px;margin-bottom:16px;">
          <div style="font-size:11px;text-transform:uppercase;font-weight:bold;color:#6E6650;">Forma de Pagamento</div>
          <div style="font-size:15px;font-weight:bold;color:#1F4A30;">${produtor.pagamento}</div>
          ${
            produtor.pagamento !== "BOLETO" && produtor.chavePix
              ? `<div style="font-size:14px;margin-top:4px;color:#1F4A30;"><b>Chave Pix:</b> ${produtor.chavePix}</div>`
              : ""
          }
        </div>`
      : "";

  const boxCliente = `<div style="background:#EDEAE0;border-radius:8px;padding:12px;margin-bottom:16px;">
    <div style="font-size:11px;text-transform:uppercase;font-weight:bold;color:#6E6650;">Para Quem (Cliente Destino)</div>
    <div style="font-size:18px;font-weight:bold;">${cliente?.nome || primeiro.clienteDestino || "—"}</div>
    ${cliente?.cidade ? `<div style="font-size:14px;color:#6E6650;">${cliente.cidade}</div>` : ""}
  </div>`;

  const corpoVale = `
    <div class="vale-conteudo" style="color:#1C1B18;${quebraPagina ? "page-break-after:always;" : ""}">
      <div style="border-bottom:2px solid #1F4A30;padding-bottom:10px;margin-bottom:10px;">
        <div style="font-size:9px;text-transform:uppercase;letter-spacing:1px;font-weight:bold;color:#6E6650;">${cadastros.nomeEmpresa || "GAC CEASA MANAGER"}</div>
        <div style="font-size:19px;font-weight:bold;color:#1F4A30;">Vale de Compra</div>
        <div style="font-size:11px;color:#1C1B18;margin-top:2px;">Data da compra: <b>${datasCompraDoGrupo(itensGrupo)}</b></div>
        <div style="font-size:10px;color:#6E6650;margin-top:2px;">Emitido em ${new Date(dataSelecionada + "T00:00:00").toLocaleDateString("pt-BR")}</div>
      </div>

      ${fornecedores.map(blocoFornecedorA4).join("")}
      ${boxCliente}

      <table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px;">
        <thead>
          <tr style="border-bottom:2px solid #1F4A30;">
            <th style="text-align:left;padding:5px 5px 5px 0;">Produto</th>
            <th style="text-align:right;padding:5px;">Qtd.</th>
            <th style="text-align:right;padding:5px;">Vlr Unit.</th>
            <th style="text-align:right;padding:5px 0 5px 5px;">Total</th>
          </tr>
        </thead>
        <tbody>${linhasTabela}</tbody>
      </table>

      <div style="display:flex;justify-content:space-between;margin-bottom:14px;align-items:flex-end;">
        <div style="text-align:left;">
          <div style="font-size:9px;text-transform:uppercase;font-weight:bold;color:#6E6650;">Total em Caixas</div>
          <div style="font-size:15px;font-weight:bold;color:#1F4A30;">${totalCx.toFixed(1).replace(/\.0$/, "")} CX</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:9px;text-transform:uppercase;font-weight:bold;color:#6E6650;">Subtotal</div>
          <div style="font-size:12px;font-family:monospace;">R$ ${subtotal.toFixed(2)}</div>
          ${
            desconto > 0
              ? `<div style="font-size:9px;text-transform:uppercase;font-weight:bold;color:#D9861C;margin-top:5px;">Desconto (-1.63%)</div>
                 <div style="font-size:12px;font-family:monospace;color:#D9861C;">-R$ ${desconto.toFixed(2)}</div>`
              : ""
          }
          <div style="font-size:9px;text-transform:uppercase;font-weight:bold;color:#6E6650;margin-top:6px;padding-top:5px;border-top:1px solid #D8CBA0;">Total do Vale</div>
          <div style="font-size:17px;font-weight:bold;color:#1F4A30;">R$ ${total.toFixed(2)}</div>
        </div>
      </div>

      <div style="font-size:9px;text-align:center;margin-top:14px;padding-top:8px;border-top:1px solid #D8CBA0;color:#6E6650;">
        Documento gerado pelo GAC CEASA Manager — ${new Date(dataSelecionada + "T00:00:00").toLocaleDateString("pt-BR")}
      </div>
    </div>`;

  const itensTermicos = itensOrdenados
    .map((i) => {
      const unidade = unidadeDoProduto(i.produto, cadastros.produtos);
      const mostrarCaixas = unidade !== "CX" && Number(i.quantidadeCaixas) > 0;
      const qtdExibida = mostrarCaixas
        ? `${i.quantidade} ${unidade} (${i.quantidadeCaixas} CX)`
        : `${i.quantidade} ${unidade}`;
      return `
        <div style="margin-bottom:6px;">
          <div style="font-weight:bold;">${i.produto}</div>${fornecedores.length > 1 ? `<div style="font-size:10px;">${nomeFornecedor(i.produtorId, cadastros)}</div>` : ""}
          <div style="display:flex;justify-content:space-between;font-size:11px;">
            <span>${qtdExibida}</span>
            <span>R$ ${(i.valorUnit || 0).toFixed(2)}</span>
            <span style="font-weight:bold;">R$ ${Number(i.valorTotal).toFixed(2)}</span>
          </div>
        </div>`;
    })
    .join("");

  const boxPagamentoTermico =
    produtor && produtor.pagamento
      ? `<div style="border-top:1px dashed #000;margin:6px 0;"></div>
         <div style="margin-bottom:4px;">
           <div style="font-size:10px;text-transform:uppercase;font-weight:bold;">Forma de Pagamento</div>
           <div style="font-size:13px;font-weight:bold;">${produtor.pagamento}</div>
           ${
             produtor.pagamento !== "BOLETO" && produtor.chavePix
               ? `<div style="font-size:11px;margin-top:2px;"><b>Chave Pix:</b> ${produtor.chavePix}</div>`
               : ""
           }
         </div>`
      : "";

  const corpoValeTermico = `
    <div class="vale-termica" style="color:#000;font-size:12px;line-height:1.4;${quebraPagina ? "page-break-after:always;" : ""}">
      <div style="text-align:center;margin-bottom:6px;">
        <div style="font-size:10px;text-transform:uppercase;font-weight:bold;">${cadastros.nomeEmpresa || "GAC CEASA MANAGER"}</div>
        <div style="font-size:16px;font-weight:bold;">VALE DE COMPRA</div>
        <div style="font-size:11px;">Data da compra: <b>${datasCompraDoGrupo(itensGrupo)}</b></div>
        <div style="font-size:10px;">Emitido em ${new Date(dataSelecionada + "T00:00:00").toLocaleDateString("pt-BR")}</div>
      </div>

      <div style="border-top:1px dashed #000;margin:6px 0;"></div>

      ${fornecedores.map(blocoFornecedorTermico).join("")}

      <div style="border-top:1px dashed #000;margin:6px 0;"></div>

      <div style="margin-bottom:4px;">
        <div style="font-size:10px;text-transform:uppercase;font-weight:bold;">Para Quem (Cliente Destino)</div>
        <div style="font-size:14px;font-weight:bold;">${cliente?.nome || primeiro.clienteDestino || "—"}</div>
        ${cliente?.cidade ? `<div style="font-size:11px;">${cliente.cidade}</div>` : ""}
      </div>

      <div style="border-top:1px dashed #000;margin:6px 0;"></div>

      <div>${itensTermicos}</div>

      <div style="border-top:1px dashed #000;margin:6px 0;"></div>

      <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:2px;">
        <span>Total em Caixas</span>
        <span style="font-weight:bold;">${totalCx.toFixed(1).replace(/\.0$/, "")} CX</span>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:12px;">
        <span>Subtotal</span>
        <span>R$ ${subtotal.toFixed(2)}</span>
      </div>
      ${
        desconto > 0
          ? `<div style="display:flex;justify-content:space-between;font-size:12px;">
               <span>Desconto (-1.63%)</span>
               <span>-R$ ${desconto.toFixed(2)}</span>
             </div>`
          : ""
      }
      <div style="border-top:1px dashed #000;margin:6px 0;"></div>
      <div style="display:flex;justify-content:space-between;font-size:15px;font-weight:bold;">
        <span>TOTAL DO VALE</span>
        <span>R$ ${total.toFixed(2)}</span>
      </div>

      <div style="border-top:1px dashed #000;margin:8px 0 4px;"></div>
      <div style="font-size:9px;text-align:center;">
        Documento gerado pelo GAC CEASA Manager — ${new Date(dataSelecionada + "T00:00:00").toLocaleDateString("pt-BR")}
      </div>
    </div>`;

  return { corpoVale, corpoValeTermico };
}

// Monta UM ÚNICO documento imprimível com todos os vales do grupo — cada
// fornecedor continua em sua própria página (quebra de página entre eles),
// mas agora abre numa aba só e imprime/salva como PDF de uma vez.
function montarDocumentoVales(listaGrupos, dataSelecionada, cadastros) {
  const primeiro = listaGrupos[0][0];
  const produtorPrimeiro = cadastros.produtores.find((p) => p.id === primeiro.produtorId);
  const titulo =
    listaGrupos.length > 1
      ? `Vales de Compra — ${new Date(dataSelecionada + "T00:00:00").toLocaleDateString("pt-BR")}`
      : `Vale de Compra - ${produtorPrimeiro?.nome || ""}`;

  let corposVale = "";
  let corposTermico = "";
  listaGrupos.forEach((itensGrupo, idx) => {
    const quebraPagina = idx < listaGrupos.length - 1;
    const { corpoVale, corpoValeTermico } = montarCorpoVale(itensGrupo, dataSelecionada, cadastros, quebraPagina);
    corposVale += corpoVale;
    corposTermico += corpoValeTermico;
  });

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${titulo}</title>
    <style id="estilo-base">
      body { font-family: -apple-system, BlinkMacSystemFont, Arial, sans-serif; margin: 0; background: #F4F2EA; }
      .barra-topo { position: sticky; top: 0; background: #fff; padding: 12px 16px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); text-align: right; }
      .botao-imprimir { background: #1F4A30; color: #fff; border: none; padding: 10px 20px; border-radius: 10px; font-weight: bold; font-size: 14px; cursor: pointer; }
      .vale-termica { display: none; }
    </style>
    <style id="estilo-grande">
      @page { size: A4 landscape; margin: 8mm; }
      .vale-conteudo { width: 140mm; margin: 0 auto; padding: 8mm 8mm 10mm; }
      @media print {
        .barra-topo { display: none !important; }
        body { background: #fff; }
        .vale-conteudo { margin: 0; }
      }
    </style>
    <style id="estilo-termica80" disabled>
      @page { size: 80mm auto; margin: 3mm 2mm; }
      .vale-conteudo { display: none !important; }
      .vale-termica { display: block !important; width: 100%; font-family: Arial, sans-serif; }
      @media print {
        .barra-topo { display: none !important; }
        body { background: #fff; }
      }
    </style>
    <style id="estilo-termica58" disabled>
      @page { size: 58mm auto; margin: 2mm 1mm; }
      .vale-conteudo { display: none !important; }
      .vale-termica { display: block !important; width: 100%; font-family: Arial, sans-serif; font-size: 11px; }
      @media print {
        .barra-topo { display: none !important; }
        body { background: #fff; }
      }
    </style>
    <script>
      // O atributo HTML "disabled" no <style> não é respeitado por todos os
      // navegadores no carregamento inicial da página (o Chrome ignora e
      // aplica a folha térmica mesmo assim) — por isso desabilita de novo
      // aqui, via JS, garantindo que "Folha Grande" seja realmente o modo
      // que aparece por padrão ao abrir a aba, até alguém clicar num botão.
      document.getElementById('estilo-termica80').disabled = true;
      document.getElementById('estilo-termica58').disabled = true;
    </script>
    </head><body>
    <div class="barra-topo">
      <button class="botao-imprimir" onclick="window.close()" style="background:#6E6650;margin-right:8px;">← Fechar</button>
      <button class="botao-imprimir" onclick="imprimirModo('grande')">🖨️ Imprimir (Folha Grande)</button>
      <button class="botao-imprimir" onclick="imprimirModo('termica80')" style="margin-left:8px;background:#6E6650;">🖨️ Térmica 80mm</button>
      <button class="botao-imprimir" onclick="imprimirModo('termica58')" style="margin-left:8px;background:#6E6650;">🖨️ Térmica 58mm</button>
    </div>
    ${corposVale}
    ${corposTermico}
    <script>
      function imprimirModo(modo) {
        document.getElementById('estilo-grande').disabled = (modo !== 'grande');
        document.getElementById('estilo-termica80').disabled = (modo !== 'termica80');
        document.getElementById('estilo-termica58').disabled = (modo !== 'termica58');
        window.print();
      }
    </script>
    </body></html>`;
}

function baixarHtml(html, nomeArquivo) {
  const blob = new Blob([html], { type: "text/html" });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nomeArquivo;
  link.click();
  window.URL.revokeObjectURL(url);
}

// Barra fixa com o botão de impressão, reaproveitada em todos os relatórios
// que abrem numa aba nova pra imprimir/salvar como PDF.
const BARRA_IMPRESSAO_CSS = `.barra-imp{position:sticky;top:0;background:#fff;padding:10px 16px;box-shadow:0 2px 8px rgba(0,0,0,0.15);text-align:right;}@media print{.barra-imp{display:none!important}}`;
const BARRA_IMPRESSAO_HTML = `<div class="barra-imp"><button onclick="window.close()" style="background:#6E6650;color:#fff;border:none;padding:10px 20px;border-radius:10px;font-weight:bold;font-size:14px;cursor:pointer;margin-right:8px;">← Fechar</button><button onclick="window.print()" style="background:#1F4A30;color:#fff;border:none;padding:10px 20px;border-radius:10px;font-weight:bold;font-size:14px;cursor:pointer;">🖨️ Imprimir / Salvar PDF</button></div>`;

// Abre o relatório numa aba nova, já pronta pra imprimir ou salvar como PDF
// pelo próprio navegador — em vez de baixar um arquivo .html separado.
// Se o navegador bloquear a aba (bloqueador de pop-up), cai pro download
// como plano B, pra nunca falhar silenciosamente sem entregar nada.
function abrirImpressao(html, nomeArquivoFallback) {
  // Escreve o relatório direto na aba nova, em vez de usar um endereço temporário (blob),
  // que no iPhone abre com erro 404.
  const janela = window.open("", "_blank");
  if (janela) {
    janela.document.open();
    janela.document.write(html);
    janela.document.close();
    return;
  }
  baixarHtml(html, nomeArquivoFallback || "documento.html");
}

function slugify(texto) {
  return (texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toUpperCase();
}

function gerarPDFVales(compras, dataSelecionada, cadastros) {
  // Um vale = um Fornecedor + um Cliente Destino + um Dia.
  // Cada fornecedor continua em sua própria página (quebra de página), mas
  // tudo abre numa aba só, já pronta pra imprimir ou salvar como PDF.
  const grupos = {};
  compras.forEach((c) => {
    const chave = `${c.produtorId}__${c.clienteDestino}__${c.data}`;
    if (!grupos[chave]) grupos[chave] = [];
    grupos[chave].push(c);
  });

  const listaGrupos = Object.values(grupos);
  if (listaGrupos.length === 0) return;

  const primeiro = listaGrupos[0][0];
  const produtor = cadastros.produtores.find((p) => p.id === primeiro.produtorId);
  const html = montarDocumentoVales(listaGrupos, dataSelecionada, cadastros);
  abrirImpressao(html, `Vale-${slugify(cadastros.clientes.find((c) => c.id === primeiro.clienteDestino)?.nome)}-${dataSelecionada}.html`);
}

// Relatório do que está em aberto (pendente) de um cliente ou produtor.
// "debitos" já vem com status/saldoAberto (calcularStatusPagamentos).
// Valor unitário de uma venda: o preço digitado no lançamento; se não houver,
// deriva do valor total dividido pela quantidade.
function valorUnitarioDebito(d) {
  if (Number(d.precoUnit) > 0) return Number(d.precoUnit);
  const qtd = Number(d.quantidade) || 0;
  return qtd > 0 ? (Number(d.valor) || 0) / qtd : 0;
}

function gerarPDFPendencias(titulo, debitos, nomeEmpresa, pagos = [], retornarHtml = false, perdasPeriodo = []) {
  const pagosValidos = pagos
    .filter((p) => !p.estornado)
    .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  const totalPago = pagosValidos.reduce((s, p) => s + (Number(p.valor) || 0), 0);
  const linhasPagos = pagosValidos
    .map(
      (p) => `<tr>
        <td style="padding:6px;border-bottom:1px solid #D8CBA0;">${fmtDate(p.data)}</td>
        <td style="padding:6px;border-bottom:1px solid #D8CBA0;text-align:right;font-weight:bold;">${fmtMoney(p.valor)}</td>
      </tr>`
    )
    .join("");
  const secaoPagos = `<div style="margin-top:24px;font-size:15px;font-weight:bold;color:#1F4A30;border-bottom:2px solid #1F4A30;padding-bottom:4px;">Pago no período</div>
    ${
      pagosValidos.length === 0
        ? `<p style="font-size:13px;">Nenhum pagamento no período.</p>`
        : `<table style="margin-top:8px;">
            <thead><tr><th>Data</th><th style="text-align:right;">Valor pago</th></tr></thead>
            <tbody>${linhasPagos}</tbody>
            <tfoot><tr><td style="padding:10px 6px;font-weight:bold;">Total pago no período</td><td style="padding:10px 6px;text-align:right;font-weight:bold;color:#1F4A30;font-size:15px;">${fmtMoney(totalPago)}</td></tr></tfoot>
          </table>`
    }`;
  const abertos = debitos
    .filter((d) => !d.pago && d.saldoAberto > 0.009)
    .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  const total = abertos.reduce((s, d) => s + d.saldoAberto, 0);
  const linhas = abertos
    .map(
      (d) => `<tr>
        <td style="padding:6px;border-bottom:1px solid #D8CBA0;">${fmtDate(d.data)}</td>
        <td style="padding:6px;border-bottom:1px solid #D8CBA0;text-align:right;">${d.quantidade ?? "—"}</td>
        <td style="padding:6px;border-bottom:1px solid #D8CBA0;">${d.produto || "—"}</td>
        <td style="padding:6px;border-bottom:1px solid #D8CBA0;text-align:right;">${fmtMoney(valorUnitarioDebito(d))}</td>
        <td style="padding:6px;border-bottom:1px solid #D8CBA0;text-align:right;">${fmtMoney(d.valor)}</td>
        <td style="padding:6px;border-bottom:1px solid #D8CBA0;text-align:right;font-weight:bold;">${fmtMoney(d.saldoAberto)}</td>
        <td style="padding:6px;border-bottom:1px solid #D8CBA0;">${d.status === "vencido" ? "Vencido" : "A vencer"}</td>
      </tr>`
    )
    .join("");
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Pendências — ${titulo}</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, Arial, sans-serif; margin: 24px; color: #1C1B18; }
      table { width: 100%; border-collapse: collapse; font-size: 13px; }
      th { text-align: left; padding: 6px; border-bottom: 2px solid #1F4A30; font-size: 12px; }
      ${BARRA_IMPRESSAO_CSS}
      @media print { body { margin: 10mm; } }
    </style></head><body>
    ${BARRA_IMPRESSAO_HTML}
    <div style="border-bottom:2px solid #1F4A30;padding-bottom:10px;margin-bottom:12px;">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;font-weight:bold;color:#6E6650;">${nomeEmpresa || "GAC CEASA MANAGER"}</div>
      <div style="font-size:20px;font-weight:bold;color:#1F4A30;">Pendências — ${titulo}</div>
      <div style="font-size:11px;color:#6E6650;margin-top:2px;">Emitido em ${new Date().toLocaleDateString("pt-BR")}</div>
    </div>
    ${
      abertos.length === 0
        ? `<p style="font-size:14px;">Nada em aberto. Tudo quitado.</p>`
        : `<table>
            <thead><tr><th>Data</th><th style="text-align:right;">Qtd</th><th>Produto</th><th style="text-align:right;">V. Unit.</th><th style="text-align:right;">Valor</th><th style="text-align:right;">Em aberto</th><th>Situação</th></tr></thead>
            <tbody>${linhas}</tbody>
            <tfoot><tr><td colspan="5" style="padding:10px 6px;font-weight:bold;">Total em aberto</td><td style="padding:10px 6px;text-align:right;font-weight:bold;color:#1F4A30;font-size:15px;">${fmtMoney(total)}</td><td></td></tr></tfoot>
          </table>`
    }
    ${secaoPagos}
    ${
      perdasPeriodo.length === 0
        ? ""
        : `<div style="margin-top:24px;font-size:15px;font-weight:bold;color:#C0392B;border-bottom:2px solid #C0392B;padding-bottom:4px;">Perdas descontadas no período</div>
           <table style="margin-top:8px;">
             <thead><tr><th>Data</th><th>Produto</th><th style="text-align:right;">Caixas descontadas</th><th style="text-align:right;">Valor descontado</th></tr></thead>
             <tbody>${perdasPeriodo
               .map(
                 (p) => `<tr>
                   <td style="padding:6px;border-bottom:1px solid #D8CBA0;">${fmtDate(p.data)}${p.motivo ? " · " + p.motivo : ""}</td>
                   <td style="padding:6px;border-bottom:1px solid #D8CBA0;">${p.produto || "—"}</td>
                   <td style="padding:6px;border-bottom:1px solid #D8CBA0;text-align:right;color:#C0392B;">-${Number(p.quantidade) || 0} CX</td>
                   <td style="padding:6px;border-bottom:1px solid #D8CBA0;text-align:right;color:#C0392B;">-${fmtMoney(Number(p.valorPerdido) || 0)}</td>
                 </tr>`
               )
               .join("")}</tbody>
           </table>`
    }
    </body></html>`;
  if (retornarHtml) return html;
  abrirImpressao(html, `Pendencias-${slugify(titulo)}-${todayISO()}.html`);
}

// Mede (em mm) a altura que o HTML de um vale ocupa quando renderizado na
// largura de uma coluna da folha (136mm) — usando um iframe isolado, com a
// mesma largura/padding da folha impressa, só pra medição (não aparece na
// tela). Usado pra decidir se dois vales cabem juntos na mesma folha: um
// vale com texto maior (chave Pix longa, desconto, muitos produtos) tem
// altura real diferente de um vale pequeno, e medir é mais confiável do
// que só contar itens.
function medirAlturaValeMm(corpoVale) {
  if (typeof document === "undefined") return 0;
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.left = "-9999px";
  iframe.style.top = "0";
  iframe.style.width = "136mm";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  doc.open();
  doc.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, Arial, sans-serif; }
    .vale-conteudo { width: 136mm; box-sizing: border-box; padding: 8mm 8mm 10mm; }
  </style></head><body>${corpoVale}</body></html>`);
  doc.close();
  const alturaPx = doc.body.scrollHeight;
  document.body.removeChild(iframe);
  return alturaPx / (96 / 25.4); // 96px = 1 polegada = 25.4mm
}

// Monta um documento com TODOS os vales do dia, agrupados por empresa
// (cliente destino): dentro de cada empresa, os vales (um por fornecedor)
// saem em pares, dois por folha A4 paisagem lado a lado — nunca misturando
// vales de empresas diferentes na mesma folha, mesmo que sobre espaço (por
// isso a última folha de cada empresa pode sair com um vale só).
// Só pareia dois vales na mesma folha quando os DOIS cabem dentro da altura
// útil da página (A4 paisagem com margem de 6mm = ~198mm): um vale grande
// demais (muitos produtos, chave Pix longa, desconto) que não coubesse do
// lado de um vale pequeno fazia a folha vazar pra uma segunda página quase
// em branco — o vale grande continuava lá, e a coluna do vale pequeno,
// que já tinha terminado na primeira, ficava vazia do lado dele. Quando um
// vale não cabe com o próximo, ele sai sozinho na própria folha.
function montarDocumentoValesPorEmpresa(gruposPorEmpresa, dataSelecionada, cadastros) {
  const dataFmt = new Date(dataSelecionada + "T00:00:00").toLocaleDateString("pt-BR");
  // Quando o documento é de uma única empresa (caso normal, já que cada
  // empresa agora abre no seu próprio documento), coloca o nome dela no
  // título — ajuda a identificar a aba/arquivo certo na hora de enviar.
  const nomeEmpresaUnica =
    gruposPorEmpresa.length === 1
      ? cadastros.clientes.find((c) => c.id === gruposPorEmpresa[0].clienteId)?.nome
      : null;
  const titulo = nomeEmpresaUnica ? `Vales de Compra — ${nomeEmpresaUnica} — ${dataFmt}` : `Vales de Compra — ${dataFmt}`;
  const ALTURA_MAX_MM = 190; // altura útil real é ~198mm; deixa margem de segurança

  const corposPorEmpresa = gruposPorEmpresa.map(({ grupos }) => ({
    itens: grupos.map((itensGrupo) => {
      const { corpoVale, corpoValeTermico } = montarCorpoVale(itensGrupo, dataSelecionada, cadastros, false);
      return { corpoVale, corpoValeTermico, alturaMm: medirAlturaValeMm(corpoVale) };
    }),
  }));

  // Versão térmica de cada vale, na mesma ordem do documento (cada uma sai
  // numa página de bobina, usada só quando o usuário escolhe 80mm ou 58mm).
  const termicos = [];
  corposPorEmpresa.forEach(({ itens }) => itens.forEach((it) => termicos.push(it.corpoValeTermico)));

  const folhas = [];
  corposPorEmpresa.forEach(({ itens }) => {
    let i = 0;
    while (i < itens.length) {
      const atual = itens[i];
      const proximo = itens[i + 1];
      if (proximo && atual.alturaMm <= ALTURA_MAX_MM && proximo.alturaMm <= ALTURA_MAX_MM) {
        folhas.push({ corpos: [atual.corpoVale, proximo.corpoVale], alturaMm: Math.max(atual.alturaMm, proximo.alturaMm) });
        i += 2;
      } else {
        folhas.push({ corpos: [atual.corpoVale], alturaMm: atual.alturaMm });
        i += 1;
      }
    }
  });

  // Altura útil da folha A4 paisagem (210mm menos as margens). Folha com vale
  // mais alto que isso é reduzida na escala certa, pra não sobrar uma segunda
  // página quase em branco com a parte de baixo do vale.
  const ALTURA_UTIL_FOLHA_MM = 196;
  let corpoFolhas = "";
  folhas.forEach((folha, idx) => {
    const quebra = idx < folhas.length - 1 ? "page-break-after:always;" : "";
    const escala = folha.alturaMm > ALTURA_UTIL_FOLHA_MM ? Math.max(0.6, ALTURA_UTIL_FOLHA_MM / folha.alturaMm) : 1;
    const zoom = escala < 1 ? `zoom:${escala.toFixed(3)};` : "";
    corpoFolhas += `<div class="folha-vales" style="${zoom}${quebra}">${folha.corpos.join("")}</div>`;
  });

  const itensTermicos = termicos
    .map(
      (corpo, idx) =>
        `<div class="termico-item"${idx < termicos.length - 1 ? ' style="page-break-after:always;"' : ""}>${corpo}</div>`
    )
    .join("");

  // Mesmo mecanismo de "Folha A4" x "Térmica" usado em montarDocumentoVales:
  // os dois layouts ficam no HTML e só um fica habilitado por vez, conforme o
  // botão clicado. Por padrão (sem clicar) sai a folha A4, como antes.
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${titulo}</title>
    <style id="estilo-base">
      body { font-family: -apple-system, BlinkMacSystemFont, Arial, sans-serif; margin: 0; background: #F4F2EA; }
      .vale-termica { display: none; }
      .termico-item { display: none; }
      ${BARRA_IMPRESSAO_CSS}
    </style>
    <style id="estilo-grande">
      @page { size: A4 landscape; margin: 6mm; }
      .folha-vales { display: flex; gap: 6mm; align-items: flex-start; }
      .vale-conteudo { width: 136mm; flex: 0 0 136mm; box-sizing: border-box; margin: 0; padding: 8mm 8mm 10mm; }
      .folha-vales .vale-conteudo:first-child:not(:last-child) { border-right: 1px dashed #B9AF8C; }
      @media print { body { background: #fff; } .barra-imp { display: none !important; } }
    </style>
    <style id="estilo-termica80" disabled>
      @page { size: 80mm auto; margin: 3mm 2mm; }
      .folha-vales { display: none !important; }
      .termico-item { display: block !important; }
      .vale-termica { display: block !important; width: 100%; font-family: Arial, sans-serif; }
      @media print { body { background: #fff; } .barra-imp { display: none !important; } }
    </style>
    <style id="estilo-termica58" disabled>
      @page { size: 58mm auto; margin: 2mm 1mm; }
      .folha-vales { display: none !important; }
      .termico-item { display: block !important; }
      .vale-termica { display: block !important; width: 100%; font-family: Arial, sans-serif; font-size: 11px; }
      @media print { body { background: #fff; } .barra-imp { display: none !important; } }
    </style>
    <script>
      // Alguns navegadores ignoram o atributo "disabled" no carregamento —
      // desabilita de novo aqui pra que a Folha A4 seja o modo padrão.
      document.getElementById('estilo-termica80').disabled = true;
      document.getElementById('estilo-termica58').disabled = true;
    </script>
    </head><body>
    <div class="barra-imp">
      <button onclick="imprimirModo('grande')" style="background:#1F4A30;color:#fff;border:none;padding:10px 20px;border-radius:10px;font-weight:bold;font-size:14px;cursor:pointer;">🖨️ Imprimir / Salvar PDF</button>
      <button onclick="imprimirModo('termica80')" style="background:#6E6650;color:#fff;border:none;padding:10px 20px;border-radius:10px;font-weight:bold;font-size:14px;cursor:pointer;margin-left:8px;">🖨️ Térmica 80mm</button>
      <button onclick="imprimirModo('termica58')" style="background:#6E6650;color:#fff;border:none;padding:10px 20px;border-radius:10px;font-weight:bold;font-size:14px;cursor:pointer;margin-left:8px;">🖨️ Térmica 58mm</button>
    </div>
    ${corpoFolhas}
    ${itensTermicos}
    <script>
      function imprimirModo(modo) {
        document.getElementById('estilo-grande').disabled = (modo !== 'grande');
        document.getElementById('estilo-termica80').disabled = (modo !== 'termica80');
        document.getElementById('estilo-termica58').disabled = (modo !== 'termica58');
        window.print();
      }
    </script>
    </body></html>`;
}

// Agrupa as compras em vales (fornecedor + cliente + dia, igual
// gerarPDFVales) e depois por empresa (cliente destino), em ordem
// alfabética — e abre UM DOCUMENTO SEPARADO PARA CADA EMPRESA (cada um na
// sua própria aba/arquivo, com o nome da empresa já no título e no nome do
// arquivo), em vez de um único documento com todo mundo junto. É assim que
// dá pra mandar o vale de uma empresa (ex.: só o do MOS) sem levar junto o
// vale de outras empresas que também compraram no mesmo dia — cada uma
// fica isolada, pronta pra imprimir/salvar como PDF e enviar sozinha.
// Chamando só com as compras de UMA empresa (ex.: o botão de cada card),
// abre exatamente um documento, só daquela empresa.
function gerarPDFValesPorEmpresa(compras, dataSelecionada, cadastros) {
  const comprasValidas = compras.filter((c) => c.clienteDestino !== "ESTOQUE");
  if (comprasValidas.length === 0) return;

  const gruposPorChave = {};
  comprasValidas.forEach((c) => {
    const chave = `${c.produtorId}__${c.clienteDestino}__${c.data}`;
    if (!gruposPorChave[chave]) gruposPorChave[chave] = [];
    gruposPorChave[chave].push(c);
  });

  const porEmpresa = {};
  Object.values(gruposPorChave).forEach((itensGrupo) => {
    const clienteId = itensGrupo[0].clienteDestino;
    if (!porEmpresa[clienteId]) porEmpresa[clienteId] = [];
    porEmpresa[clienteId].push(itensGrupo);
  });

  const empresasOrdenadas = Object.keys(porEmpresa).sort((a, b) => {
    const nomeA = cadastros.clientes.find((c) => c.id === a)?.nome || a;
    const nomeB = cadastros.clientes.find((c) => c.id === b)?.nome || b;
    return nomeA.localeCompare(nomeB, "pt-BR");
  });

  empresasOrdenadas.forEach((clienteId) => {
    const grupos = [...porEmpresa[clienteId]].sort((g1, g2) => {
      const p1 = cadastros.produtores.find((p) => p.id === g1[0].produtorId)?.nome || "";
      const p2 = cadastros.produtores.find((p) => p.id === g2[0].produtorId)?.nome || "";
      return p1.localeCompare(p2, "pt-BR");
    });
    const nomeEmpresa = cadastros.clientes.find((c) => c.id === clienteId)?.nome || clienteId;
    const html = montarDocumentoValesPorEmpresa([{ clienteId, grupos }], dataSelecionada, cadastros);
    abrirImpressao(html, `Vales-${slugify(nomeEmpresa)}-${dataSelecionada}.html`);
  });
}

// Monta o corpo de UM recibo de entrega (sem preços/valores) — mesmo
// conteúdo do ReciboEntregaView (produto, quantidade e dados de entrega,
// sem preço unitário nem total), pra imprimir de uma vez todas as entregas
// do dia numa aba só.
function montarCorpoReciboEntrega(grupo, dataSelecionada, cadastros, quebraPagina) {
  const venda = grupo[0];
  const cliente = venda.avista ? { nome: venda.nomeAvulso } : cadastros.clientes.find((c) => c.id === venda.clienteId);
  const entrega = venda.entrega || {};
  const linhasProdutos = [...grupo]
    .sort((a, b) => a.produto.localeCompare(b.produto, "pt-BR"))
    .map((i) => {
      const un = unidadeDoProduto(i.produto, cadastros.produtos);
      const cx = un !== "CX" && Number(i.quantidadeCaixas) > 0 ? ` (${i.quantidadeCaixas} CX)` : "";
      return `<div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;padding:3px 0;border-bottom:1px solid #D8CBA0;">
          <span style="font-weight:bold;">${i.produto}</span>
          <span style="color:#1F4A30;white-space:nowrap;">${i.quantidade} ${un}${cx}</span>
        </div>`;
    })
    .join("");

  const boxCaixas =
    entrega.caixasEmprestadas && entrega.obsCaixas
      ? `<div style="font-size:13px;margin-top:4px;color:#D9861C;">📦 ${entrega.obsCaixas}</div>`
      : "";

  // Um recibo só, sem versão separada pra térmica — o mesmo conteúdo é
  // reaproveitado nos três formatos de impressão (só o tamanho da página
  // muda), pra sair igual na térmica e na folha grande, do mesmo jeito que
  // já saía certinho na térmica quando impresso individualmente pela tela.
  const corpoRecibo = `
    <div class="recibo-conteudo" style="color:#1C1B18;${quebraPagina ? "page-break-after:always;" : ""}">
      <div style="border-bottom:2px solid #1F4A30;padding-bottom:10px;margin-bottom:10px;">
        <div style="font-size:9px;text-transform:uppercase;letter-spacing:1px;font-weight:bold;color:#6E6650;">${cadastros.nomeEmpresa || "GAC CEASA MANAGER"}</div>
        <div style="font-size:19px;font-weight:bold;color:#1F4A30;">Recibo de Entrega</div>
        <div style="font-size:10px;color:#6E6650;margin-top:2px;">Emitido em ${new Date(dataSelecionada + "T00:00:00").toLocaleDateString("pt-BR")}</div>
      </div>

      <div style="margin-bottom:10px;">
        <div style="font-size:9px;text-transform:uppercase;font-weight:bold;color:#6E6650;">Cliente</div>
        <div style="font-size:14px;font-weight:bold;">${cliente?.nome || "—"}</div>
        ${cliente?.cidade ? `<div style="font-size:11px;color:#6E6650;">${cliente.cidade}</div>` : ""}
      </div>

      <div style="background:#EDEAE0;border-radius:8px;padding:12px;margin-bottom:16px;">
        <div style="font-size:9px;text-transform:uppercase;font-weight:bold;color:#6E6650;margin-bottom:4px;">Produtos desta entrega</div>
        ${linhasProdutos}
      </div>

      <div style="margin-bottom:16px;">
        <div style="font-size:9px;text-transform:uppercase;font-weight:bold;color:#6E6650;margin-bottom:4px;">Dados de Entrega</div>
        <div style="font-size:13px;">Placa: ${entrega.placa || "—"}</div>
        <div style="font-size:13px;">Local: ${entrega.localEntrega || "—"}</div>
        <div style="font-size:13px;">Carregador: ${entrega.carregador || "—"}</div>
        <div style="font-size:13px;">Caixas Emprestadas: ${entrega.caixasEmprestadas ? "Sim" : "Não"}</div>
        ${boxCaixas}
      </div>

      <div style="margin-top:24px;padding-top:12px;border-top:1px solid #D8CBA0;">
        <div style="font-size:11px;color:#6E6650;margin-bottom:20px;">Confiro que recebi a mercadoria acima, na quantidade indicada.</div>
        <div style="font-size:11px;text-align:center;color:#6E6650;">
          _____________________________________<br/>Assinatura de quem recebeu
        </div>
      </div>

      <div style="font-size:9px;text-align:center;margin-top:14px;padding-top:8px;border-top:1px solid #D8CBA0;color:#6E6650;">
        Documento gerado pelo GAC CEASA Manager — ${new Date(dataSelecionada + "T00:00:00").toLocaleDateString("pt-BR")}
      </div>
    </div>`;

  return { corpoRecibo };
}

// Monta UM ÚNICO documento imprimível com o recibo de entrega (sem
// preços/valores) de TODAS as vendas do dia — cada venda continua em sua
// própria página (quebra de página entre elas), mas tudo abre numa aba só,
// já pronta pra imprimir ou salvar como PDF de uma vez. É só o que
// acompanha a carga; o pedido de venda com os valores continua sendo
// impresso manualmente, venda por venda, quando precisar. O recibo é o
// mesmo nos três formatos — só o tamanho da página muda — pra sair igual
// na térmica e na folha grande.
function montarDocumentoRecibosEntrega(vendasDoDia, dataSelecionada, cadastros) {
  const titulo = `Recibos de Entrega — ${new Date(dataSelecionada + "T00:00:00").toLocaleDateString("pt-BR")}`;

  let corposRecibo = "";
  const grupos = agruparEntregasPapel(vendasDoDia);
  grupos.forEach((grupo, idx) => {
    const quebraPagina = idx < grupos.length - 1;
    const { corpoRecibo } = montarCorpoReciboEntrega(grupo, dataSelecionada, cadastros, quebraPagina);
    corposRecibo += corpoRecibo;
  });

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${titulo}</title>
    <style id="estilo-base">
      body { font-family: -apple-system, BlinkMacSystemFont, Arial, sans-serif; margin: 0; background: #F4F2EA; }
      .barra-topo { position: sticky; top: 0; background: #fff; padding: 12px 16px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); text-align: right; }
      .botao-imprimir { background: #1F4A30; color: #fff; border: none; padding: 10px 20px; border-radius: 10px; font-weight: bold; font-size: 14px; cursor: pointer; }
    </style>
    <style id="estilo-grande">
      @page { size: A4; margin: 15mm; }
      .recibo-conteudo { max-width: 140mm; margin: 0 auto; padding: 8mm 8mm 10mm; }
      @media print {
        .barra-topo { display: none !important; }
        body { background: #fff; }
        .recibo-conteudo { margin: 0; }
      }
    </style>
    </head><body>
    <div class="barra-topo">
      <button class="botao-imprimir" onclick="window.close()" style="background:#6E6650;margin-right:8px;">← Fechar</button>
      <button class="botao-imprimir" onclick="imprimirModo('grande')">🖨️ Imprimir (Folha Grande)</button>
      <button class="botao-imprimir" onclick="imprimirTermicaSeparada('termica80')" style="margin-left:8px;background:#6E6650;">🖨️ Térmica 80mm</button>
      <button class="botao-imprimir" onclick="imprimirTermicaSeparada('termica58')" style="margin-left:8px;background:#6E6650;">🖨️ Térmica 58mm</button>
    </div>
    ${corposRecibo}
    <script>
      function imprimirModo(modo) {
        document.getElementById('estilo-grande').disabled = (modo !== 'grande');
        window.print();
      }

      // A impressora térmica trata o lote inteiro como um rolo contínuo e só
      // corta uma vez, no final de todo o trabalho — por isso, com todos os
      // recibos numa página só, não saía corte entre cada um. Pra cortar
      // entre cada recibo, manda cada um como um trabalho de impressão
      // separado: a maioria das impressoras térmicas corta ao final de cada
      // trabalho (desde que o corte automático esteja ligado nas
      // configurações dela no computador/driver).
      function imprimirTermicaSeparada(modo) {
        const pageCss =
          modo === 'termica80'
            ? '@page { size: 80mm auto; margin: 3mm 2mm; } body{margin:0;background:#fff;} .recibo-conteudo{max-width:100%;width:100%;margin:0;padding:0;}'
            : '@page { size: 58mm auto; margin: 2mm 1mm; } body{margin:0;background:#fff;} .recibo-conteudo{max-width:100%;width:100%;margin:0;padding:0;}';
        const recibos = Array.from(document.querySelectorAll('.recibo-conteudo'));
        let idx = 0;

        function imprimirProximo() {
          if (idx >= recibos.length) return;
          const iframe = document.createElement('iframe');
          iframe.style.position = 'fixed';
          iframe.style.right = '0';
          iframe.style.bottom = '0';
          iframe.style.width = '0';
          iframe.style.height = '0';
          iframe.style.border = '0';
          document.body.appendChild(iframe);
          const doc = iframe.contentDocument;
          doc.open();
          doc.write(
            '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>' +
              pageCss +
              '</style></head><body>' +
              recibos[idx].outerHTML +
              '</body></html>'
          );
          doc.close();

          const avancar = () => {
            iframe.contentWindow.removeEventListener('afterprint', avancar);
            setTimeout(() => {
              document.body.removeChild(iframe);
              idx++;
              imprimirProximo();
            }, 400);
          };

          iframe.onload = () => {
            iframe.contentWindow.addEventListener('afterprint', avancar);
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
          };
        }

        imprimirProximo();
      }
    </script>
    </body></html>`;
}

// Imprime, numa aba só, o recibo de entrega (sem preços) de TODAS as vendas
// do dia de uma vez — inclusive as que ainda não têm placa/local/carregador
// preenchidos (aparecem como "—", pra completar à mão se precisar).
// Térmica: um PDF por recibo, cada um na largura do rolo. Cada arquivo vira um
// trabalho de impressão separado, então a térmica corta entre um recibo e outro.
async function gerarPdfsRecibosTermicos(vendas, dataSelecionada, cadastros, formato) {
  const larguraPapel = formato === "80" ? 80 : 58;
  const margem = formato === "80" ? 3 : 2;
  const larguraMm = larguraPapel - margem * 2;
  const grupos = agruparEntregasPapel(vendas);
  if (grupos.length === 0) throw new Error("sem recibos");
  const html2canvas = (await import("html2canvas")).default;
  const { jsPDF } = await import("jspdf");
  const arquivos = [];
  for (let i = 0; i < grupos.length; i++) {
    const { corpoRecibo } = montarCorpoReciboEntrega(grupos[i], dataSelecionada, cadastros, false);
    const wrap = document.createElement("div");
    wrap.style.cssText = `position:fixed;left:-10000px;top:0;background:#fff;color:#1C1B18;width:${larguraMm * 3.78}px;`;
    wrap.innerHTML = corpoRecibo;
    document.body.appendChild(wrap);
    try {
      const alvo = wrap.querySelector(".recibo-conteudo") || wrap;
      const canvas = await html2canvas(alvo, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
      const imgData = canvas.toDataURL("image/jpeg", 0.92);
      const imgH = canvas.height * (larguraMm / canvas.width);
      const pdf = new jsPDF({ unit: "mm", format: [larguraPapel, imgH + margem * 2] });
      pdf.addImage(imgData, "JPEG", margem, margem, larguraMm, imgH);
      const nome = `Recibo-${formato}mm-${String(i + 1).padStart(2, "0")}-${dataSelecionada}.pdf`;
      arquivos.push(new File([pdf.output("blob")], nome, { type: "application/pdf" }));
    } finally {
      wrap.remove();
    }
  }
  return arquivos;
}

// Botões Gerar PDF da lista de entregas do dia: folha A4 (todos juntos),
// térmica 80mm e térmica 58mm (um recibo por página). Os três são preparados ao abrir a tela.
function MenuGerarPdfEntregasDia({ vendasDoDia, dataSelecionada, cadastros, chave }) {
  const [arquivos, setArquivos] = useState({});
  const [status, setStatus] = useState("Preparando PDFs...");

  useEffect(() => {
    let cancelado = false;
    setArquivos({});
    setStatus("Preparando PDFs...");
    const timer = setTimeout(async () => {
      const pronto = {};
      try {
        const html = gerarPDFRecibosEntrega(vendasDoDia, dataSelecionada, cadastros, true);
        pronto.a4 = await gerarArquivoPdfDeHtml(html, `Recibos-Entrega-${dataSelecionada}.pdf`);
        pronto.t80 = await gerarPdfsRecibosTermicos(vendasDoDia, dataSelecionada, cadastros, "80");
        pronto.t58 = await gerarPdfsRecibosTermicos(vendasDoDia, dataSelecionada, cadastros, "58");
        if (!cancelado) {
          setArquivos(pronto);
          setStatus("");
        }
      } catch (e) {
        if (!cancelado) setStatus("Não foi possível preparar o PDF");
      }
    }, 300);
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  const opcoes = [
    { id: "a4", label: "📄 PDF folha A4" },
    { id: "t80", label: "📄 PDF 80mm" },
    { id: "t58", label: "📄 PDF 58mm" },
  ];

  if (status) {
    return (
      <button disabled className="w-full mt-3 px-4 py-3 rounded-xl font-bold text-sm text-white" style={{ background: C.green700, opacity: 0.6 }}>
        {status}
      </button>
    );
  }

  return (
    <div className="grid grid-cols-3 gap-2 mt-3">
      {opcoes.map((o) => (
        <button
          key={o.id}
          onClick={() => arquivos[o.id] && compartilharArquivoPdf(arquivos[o.id])}
          disabled={!arquivos[o.id]}
          className="px-2 py-3 rounded-xl font-bold text-xs text-white"
          style={{ background: C.green700, opacity: arquivos[o.id] ? 1 : 0.6 }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function gerarPDFRecibosEntrega(vendas, dataSelecionada, cadastros, retornarHtml = false) {
  if (vendas.length === 0) return;
  const html = montarDocumentoRecibosEntrega(vendas, dataSelecionada, cadastros);
  if (retornarHtml) return html;
  abrirImpressao(html, `Recibos-Entrega-${dataSelecionada}.html`);
}
/* GERADOR DE PDF - RELATÓRIO DE VENDAS DO DIA */
function gerarPDFRelatorioVendas(vendas, dataSelecionada, cadastros, lucroDia, retornarHtml = false) {
  // Vendas à vista não aparecem por cliente (não têm cadastro); entram só no resumo.
  const avistasDia = vendas.filter(v => v.avista);
  const porCliente = {};
  vendas.filter(v => !v.avista).forEach(v => {
    if (!porCliente[v.clienteId]) porCliente[v.clienteId] = [];
    porCliente[v.clienteId].push(v);
  });

  let html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Relatório de Vendas</title><style>body{font-family:Arial;margin:20px}table{width:100%;border-collapse:collapse}th{background:#1E4A30;color:white;padding:10px}td{padding:8px;border-bottom:1px solid #ddd}.cliente-title{background:#276642;color:white;padding:8px;margin:14px 0 10px 0;font-weight:bold}.total{font-weight:bold;text-align:right;padding:10px}.total-geral{font-weight:bold;text-align:right;padding:14px;font-size:18px;border-top:3px solid #1E4A30;margin-top:20px}.resumo{background:#F0ECD8;padding:12px;border-radius:6px;margin-bottom:20px}${BARRA_IMPRESSAO_CSS}</style></head><body>${BARRA_IMPRESSAO_HTML}<h1>🧾 RELATÓRIO DE VENDAS DO DIA</h1><p>Data: ${new Date(dataSelecionada+'T00:00:00').toLocaleDateString('pt-BR')}</p>`;

  const totalQtdGeral = vendas.reduce(
    (s, v) => s + caixasEquivalentes(v, cadastros.produtos),
    0
  );
  const totalValorGeral = vendas.reduce((s, v) => s + Number(v.valorFinal || v.valorTotal), 0);
  const totalPago = vendas.filter(v => v.status === "Pago").reduce((s, v) => s + Number(v.valorFinal || v.valorTotal), 0);
  const totalPendente = vendas.filter(v => v.status !== "Pago").reduce((s, v) => s + Number(v.valorFinal || v.valorTotal), 0);

  html += `<div class="resumo">
    <b>Total de vendas:</b> ${vendas.length} · <b>Total de itens:</b> ${totalQtdGeral.toFixed(1).replace(/\.0$/, '')} CX<br>
    <b>Pago:</b> R$ ${totalPago.toFixed(2)} · <b>Pendente:</b> R$ ${totalPendente.toFixed(2)}
  </div>`;

  if (lucroDia) {
    const corL = lucroDia.lucro >= 0 ? '#1E7A45' : '#C0392B';
    html += `<div class="resumo" style="background:#E8F4EC"><b>💰 LUCRO DO DIA · COMPRA × VENDA</b><br>
      Vendido: <b>R$ ${lucroDia.totalVendido.toFixed(2)}</b> · Custo da compra: <b>R$ ${lucroDia.totalCusto.toFixed(2)}</b> ·
      ${lucroDia.despesasDoDia > 0 ? `Despesas do dia: <b>R$ ${lucroDia.despesasDoDia.toFixed(2)}</b> · ` : ""}Lucro${lucroDia.despesasDoDia > 0 ? " líquido" : ""}: <b style="color:${corL}">R$ ${lucroDia.lucro.toFixed(2)}</b> (${fmtPct(lucroDia.margem)} de margem)
    </div>
    <table><tr><th>Produto</th><th>Qtd</th><th>Venda méd.</th><th>Compra méd.</th><th>Vendido</th><th>Custo</th><th>Lucro</th><th>Margem</th><th>Custo vem de</th></tr>`;
    lucroDia.porProduto.forEach((g) => {
      const un = unidadeDoProduto(g.chave, cadastros.produtos);
      const vm = g.qtd > 0 ? g.valor / g.qtd : 0;
      const cm = g.qtd > 0 ? g.custo / g.qtd : 0;
      const mg = g.valor > 0 ? (g.lucro / g.valor) * 100 : 0;
      html += `<tr><td>${g.chave}${g.semCusto ? ' ⚠️' : ''}</td><td>${Number(g.qtd.toFixed(2))} ${un}</td><td>R$ ${vm.toFixed(2)}</td><td>R$ ${cm.toFixed(2)}</td><td>R$ ${g.valor.toFixed(2)}</td><td>R$ ${g.custo.toFixed(2)}</td><td style="color:${g.lucro >= 0 ? '#1E7A45' : '#C0392B'}"><b>R$ ${g.lucro.toFixed(2)}</b></td><td>${fmtPct(mg)}</td><td>${textoDatasCompra(g.datasCompra, dataSelecionada) || '—'}</td></tr>`;
    });
    html += `</table>`;
    if (lucroDia.temSemCusto) {
      html += `<p style="font-size:12px">⚠️ Produto sem compra registrada nem custo médio no cadastro: parte da venda entrou sem custo.</p>`;
    }
  }

  Object.entries(porCliente).forEach(([clienteId, itens]) => {
    const cliente = cadastros.clientes.find(c => c.id === clienteId);
    const itensOrdenados = [...itens].sort((a, b) => a.produto.localeCompare(b.produto));
    html += `<div class="cliente-title">👤 ${cliente?.nome || clienteId}</div><table><tr><th>Produto</th><th>Qtd</th><th>V.Unit</th><th>Total</th><th>Status</th></tr>`;
    let total = 0;
    itensOrdenados.forEach(item => {
      const valor = item.valorFinal || item.valorTotal;
      const unidade = unidadeDoProduto(item.produto, cadastros.produtos);
      total += valor;
      html += `<tr><td>${item.produto}</td><td>${item.quantidade} ${unidade}</td><td>R$ ${(item.precoUnit||0).toFixed(2)}</td><td>R$ ${valor.toFixed(2)}</td><td>${item.status || '—'}</td></tr>`;
    });
    html += `</table><div class="total">Total: R$ ${total.toFixed(2)}</div>`;
  });

  if (avistasDia.length > 0) {
    const totalAvista = avistasDia.reduce((s, v) => s + Number(v.valorFinal || v.valorTotal), 0);
    html += `<div class="cliente-title">🧾 Vendas à vista</div><div class="total">${avistasDia.length} venda(s) · Total: R$ ${totalAvista.toFixed(2)}</div>`;
  }

  html += `<div class="total-geral">Total Geral do Dia: R$ ${totalValorGeral.toFixed(2)}</div>`;
  html += `</body></html>`;
  if (retornarHtml) return html;
  abrirImpressao(html, `Relatorio-Vendas-${dataSelecionada}.html`);
}

// Transforma um relatório em HTML (o mesmo que abre para imprimir) em um PDF A4.
// O HTML é carregado num quadro isolado, para não misturar o CSS do relatório com o app.
async function gerarArquivoPdfDeHtml(html, nomeArquivo) {
  const quadro = document.createElement("iframe");
  quadro.style.cssText = "position:fixed;left:-10000px;top:0;width:718px;height:1000px;border:0;background:#fff;";
  document.body.appendChild(quadro);
  try {
    await new Promise((resolve) => {
      quadro.onload = resolve;
      quadro.srcdoc = html;
    });
    const doc = quadro.contentDocument;
    // Tira os botões da página (barra de impressão e botões das térmicas), para não aparecerem no PDF
    doc.querySelectorAll(".barra-imp, .nao-imprimir, .botao-imprimir, button").forEach((e) => e.remove());
    const html2canvas = (await import("html2canvas")).default;
    const { jsPDF } = await import("jspdf");
    const canvas = await html2canvas(doc.body, { scale: 2, backgroundColor: "#ffffff", useCORS: true, windowWidth: 718 });
    const larguraMm = 190;
    const imgH = canvas.height * (larguraMm / canvas.width);
    const alturaUtil = 281;
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    // JPEG (e não PNG) para o arquivo ficar bem menor, sem perda visível no papel
    const imgData = canvas.toDataURL("image/jpeg", 0.92);
    let restante = imgH;
    let deslocamento = 0;
    while (restante > 0) {
      pdf.addImage(imgData, "JPEG", 8, 8 - deslocamento, larguraMm, imgH);
      restante -= alturaUtil;
      deslocamento += alturaUtil;
      if (restante > 0) pdf.addPage();
    }
    const blob = pdf.output("blob");
    return new File([blob], nomeArquivo, { type: "application/pdf" });
  } finally {
    quadro.remove();
  }
}

// Botão Gerar PDF do relatório de vendas do dia. Prepara o PDF ao abrir a tela,
// para que o compartilhamento abra direto no toque (o iPhone recusa depois de uma espera).
function BotaoPdfRelatorioVendas({ vendasDoDia, dataSelecionada, cadastros, lucroDia }) {
  const [pdfPronto, setPdfPronto] = useState(null);
  const [pdfStatus, setPdfStatus] = useState("Preparando PDF...");

  useEffect(() => {
    let cancelado = false;
    setPdfPronto(null);
    setPdfStatus("Preparando PDF...");
    const timer = setTimeout(async () => {
      try {
        const html = gerarPDFRelatorioVendas(vendasDoDia, dataSelecionada, cadastros, lucroDia, true);
        const arquivo = await gerarArquivoPdfDeHtml(html, `Relatorio-Vendas-${dataSelecionada}.pdf`);
        if (!cancelado) {
          setPdfPronto(arquivo);
          setPdfStatus("");
        }
      } catch (e) {
        if (!cancelado) setPdfStatus("Não foi possível preparar o PDF");
      }
    }, 300);
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataSelecionada, vendasDoDia.length, lucroDia]);

  return (
    <button
      onClick={() => pdfPronto && compartilharArquivoPdf(pdfPronto)}
      disabled={!pdfPronto}
      className="w-full px-4 py-3 rounded-lg font-bold text-sm mt-2"
      style={{ background: "#2E6DA4", color: "#fff", opacity: pdfPronto ? 1 : 0.6 }}
    >
      {pdfPronto ? "📄 Gerar PDF" : pdfStatus}
    </button>
  );
}

// Botão Gerar PDF genérico para qualquer relatório que monta HTML.
// Prepara o PDF antes do toque (o iPhone recusa compartilhar depois de uma espera).
function BotaoGerarPdfHtml({ gerarHtml, nomeArquivo, chave, ativo = true, className, style }) {
  const [pdfPronto, setPdfPronto] = useState(null);
  const [pdfStatus, setPdfStatus] = useState("Preparando PDF...");

  useEffect(() => {
    let cancelado = false;
    setPdfPronto(null);
    setPdfStatus("Preparando PDF...");
    if (!ativo) {
      setPdfStatus("Sem dados para o PDF");
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const html = gerarHtml();
        if (!html) throw new Error("sem conteúdo");
        const arquivo = await gerarArquivoPdfDeHtml(html, nomeArquivo);
        if (!cancelado) {
          setPdfPronto(arquivo);
          setPdfStatus("");
        }
      } catch (e) {
        if (!cancelado) setPdfStatus("Não foi possível preparar o PDF");
      }
    }, 300);
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, ativo]);

  return (
    <button
      onClick={() => pdfPronto && compartilharArquivoPdf(pdfPronto)}
      disabled={!pdfPronto}
      className={className || "w-full px-4 py-3 rounded-lg font-bold text-sm mt-2"}
      style={{ background: "#2E6DA4", color: "#fff", opacity: pdfPronto ? 1 : 0.6, ...style }}
    >
      {pdfPronto ? "📄 Gerar PDF" : pdfStatus}
    </button>
  );
}

/* ====================================================================== */
/* Folha de Pedido Tab - Mostra compras por cliente com filtro de data   */
/* ====================================================================== */
function FolhaDePedidoTab({ cadastros, transacoes }) {
  const [dataSelecionada, setDataSelecionada] = useState(todayISO());
  const [clienteSelecionado, setClienteSelecionado] = useState("");

  const comprasHoje = transacoes.compras.filter((c) => c.clienteDestino !== "ESTOQUE" && compraNoDiaOuPendente(c, dataSelecionada, transacoes.diasFinalizados));
  const clientesUnicos = [...new Set(comprasHoje.map((c) => c.clienteDestino))];
  
  const comprasDoCliente = clienteSelecionado ? comprasHoje.filter((c) => c.clienteDestino === clienteSelecionado) : [];
  const totalQtd = comprasDoCliente.reduce(
    (s, c) => s + caixasEquivalentes(c, cadastros.produtos),
    0
  );
  const totalValor = comprasDoCliente.reduce((s, c) => s + Number(c.valorFinal || c.valorTotal), 0);

  return (
    <div>
      <Field label="Data">
        <TextInput type="date" value={dataSelecionada} onChange={(e) => { setDataSelecionada(e.target.value); setClienteSelecionado(""); }} />
      </Field>

      <Field label="Cliente">
        <Select value={clienteSelecionado} onChange={(e) => setClienteSelecionado(e.target.value)}>
          <option value="">Selecione um cliente</option>
          {clientesUnicos.map((clienteId) => {
            const cl = cadastros.clientes.find((c) => c.id === clienteId);
            return <option key={clienteId} value={clienteId}>{cl?.nome}</option>;
          })}
        </Select>
      </Field>

      {clienteSelecionado && (
        <Card style={{ marginTop: 16 }}>
          <div className="flex justify-between items-center mb-3">
            <div className="font-bold" style={{ color: C.green700 }}>Total de Itens: {totalQtd.toFixed(1).replace(/\.0$/, "")} CX</div>
            <div className="font-bold" style={{ color: C.green700, fontFamily: monoFont }}>{fmtMoney(totalValor)}</div>
          </div>
          {comprasDoCliente
            .slice()
            .sort((a, b) => (a.produto || "").localeCompare(b.produto || "", "pt-BR"))
            .map((c) => {
              const produtor = cadastros.produtores.find((p) => p.id === c.produtorId);
              const valorItem = c.valorFinal || c.valorTotal;
              const unidade = unidadeDoProduto(c.produto, cadastros.produtos);
              const cxEquiv = caixasEquivalentes(c, cadastros.produtos);
              return (
                <Card key={c.id} style={{ marginBottom: 12, background: C.cardAlt }}>
                  <div className="flex justify-between">
                    <div className="flex-1">
                      <div className="font-bold text-sm">{c.produto}</div>
                      <div className="text-xs" style={{ color: C.inkSoft }}>{produtor?.nome}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold">{c.quantidade} {unidade}</div>
                      {unidade !== "CX" && (
                        <div className="text-xs" style={{ color: C.amber500 }}>
                          ≈{cxEquiv.toFixed(1).replace(/\.0$/, "")} CX
                        </div>
                      )}
                      <div className="text-xs" style={{ fontFamily: monoFont, color: C.inkSoft }}>
                        {fmtMoney(c.valorUnit)} un · {fmtMoney(valorItem)}
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
        </Card>
      )}

      {comprasDoCliente.length > 0 && (
        <div className="flex flex-col gap-2 mt-4">
          <button
            onClick={() => gerarPDFFolhaPedido(comprasDoCliente.sort((a, b) => a.produto.localeCompare(b.produto)), dataSelecionada, cadastros)}
            className="w-full px-4 py-3 rounded-lg font-bold text-sm"
            style={{ background: C.amber500, color: C.ink }}
          >
            🖨️ Imprimir Folha Pedido
          </button>
        </div>
      )}
    </div>
  );
}
function FolhaDeCargaTab({ cadastros, transacoes }) {
  const [dataSelecionada, setDataSelecionada] = useState(todayISO());
  const [clienteSelecionado, setClienteSelecionado] = useState("");

  const comprasHoje = transacoes.compras.filter((c) => c.clienteDestino !== "ESTOQUE" && compraNoDiaOuPendente(c, dataSelecionada, transacoes.diasFinalizados));
  const clientesUnicos = [...new Set(comprasHoje.map((c) => c.clienteDestino))];
  
  const comprasDoCliente = clienteSelecionado ? comprasHoje.filter((c) => c.clienteDestino === clienteSelecionado) : [];
  const totalQtd = comprasDoCliente.reduce(
    (s, c) => s + caixasEquivalentes(c, cadastros.produtos),
    0
  );

  return (
    <div>
      <Field label="Data">
        <TextInput type="date" value={dataSelecionada} onChange={(e) => { setDataSelecionada(e.target.value); setClienteSelecionado(""); }} />
      </Field>

      <Field label="Cliente">
        <Select value={clienteSelecionado} onChange={(e) => setClienteSelecionado(e.target.value)}>
          <option value="">Selecione um cliente</option>
          {clientesUnicos.map((clienteId) => {
            const cl = cadastros.clientes.find((c) => c.id === clienteId);
            return <option key={clienteId} value={clienteId}>{cl?.nome}</option>;
          })}
        </Select>
      </Field>

      {clienteSelecionado && (
        <Card style={{ marginTop: 16 }}>
          <div className="mb-3 font-bold" style={{ color: C.green700 }}>Total: {totalQtd.toFixed(1).replace(/\.0$/, "")} CX</div>
          {comprasDoCliente
            .slice()
            .sort((a, b) => (a.produto || "").localeCompare(b.produto || "", "pt-BR"))
            .map((c) => {
            const produtor = cadastros.produtores.find((p) => p.id === c.produtorId);
            const unidade = unidadeDoProduto(c.produto, cadastros.produtos);
            const cxEquiv = caixasEquivalentes(c, cadastros.produtos);
            return (
              <Card key={c.id} style={{ marginBottom: 12, background: C.cardAlt }}>
                <div className="flex justify-between">
                  <div className="flex-1">
                    <div className="font-bold text-sm">{c.produto}</div>
                    <div className="text-xs" style={{ color: C.inkSoft }}>{produtor?.nome}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold">{c.quantidade} {unidade}</div>
                    {unidade !== "CX" && (
                      <div className="text-xs" style={{ color: C.amber500 }}>
                        ≈{cxEquiv.toFixed(1).replace(/\.0$/, "")} CX
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </Card>
      )}

      {comprasDoCliente.length > 0 && (
        <button
          onClick={() => gerarPDFFolhaCarga(comprasDoCliente.sort((a, b) => a.produto.localeCompare(b.produto)), dataSelecionada, cadastros)}
          className="w-full px-4 py-3 rounded-lg font-bold text-sm mt-4"
          style={{ background: C.amber500, color: C.ink }}
        >
          📥 Download Folha Carga
        </button>
      )}
    </div>
  );
}

/* ====================================================================== */
/* Relatório de Vendas do Dia - todas as vendas, agrupadas por cliente   */
/* ====================================================================== */
// Período do relatório: semana vai de segunda a domingo (da data escolhida); mês é o mês inteiro.
const isoDeData = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function intervaloPeriodo(modo, dataRef, mesSel) {
  if (modo === "mes") {
    const ini = new Date(`${mesSel}-01T00:00:00`);
    const fim = new Date(ini.getFullYear(), ini.getMonth() + 1, 0);
    return { inicio: isoDeData(ini), fim: isoDeData(fim), titulo: `Mês de ${nomeDoMes(mesSel)}` };
  }
  const d = new Date(`${dataRef}T00:00:00`);
  const dow = (d.getDay() + 6) % 7; // 0 = segunda
  const ini = new Date(d);
  ini.setDate(d.getDate() - dow);
  const fim = new Date(ini);
  fim.setDate(ini.getDate() + 6);
  return {
    inicio: isoDeData(ini),
    fim: isoDeData(fim),
    titulo: `Semana de ${fmtDate(isoDeData(ini))} a ${fmtDate(isoDeData(fim))}`,
  };
}
// Lucro do período = soma do lucro de cada dia com vendas, agrupado por produto e por cliente.
function calcularLucroPeriodo(transacoes, cadastros, inicio, fim) {
  const custos = calcularCustoVendas(transacoes, cadastros);
  const dias = [...new Set((transacoes.vendas || []).filter((v) => v.data >= inicio && v.data <= fim).map((v) => v.data))];
  const somaGrupo = (mapa, g) => {
    const x = mapa[g.chave] || (mapa[g.chave] = { chave: g.chave, qtd: 0, caixas: 0, valor: 0, custo: 0, lucro: 0 });
    x.qtd += g.qtd;
    x.caixas += g.caixas;
    x.valor += g.valor;
    x.custo += g.custo;
    x.lucro += g.lucro;
  };
  const acc = { totalVendido: 0, totalCusto: 0, temSemCusto: false, mapaProduto: {}, mapaCliente: {} };
  dias.forEach((dia) => {
    const r = calcularLucroDoDia(transacoes, cadastros, dia, custos);
    acc.totalVendido += r.totalVendido;
    acc.totalCusto += r.totalCusto;
    acc.temSemCusto = acc.temSemCusto || r.temSemCusto;
    r.porProduto.forEach((g) => somaGrupo(acc.mapaProduto, g));
    r.porCliente.forEach((g) => somaGrupo(acc.mapaCliente, g));
  });
  // Despesas do período (todas as datas no intervalo, mesmo em dias sem venda), descontadas só do total
  const despesasLista = (transacoes.despesas || [])
    .filter((d) => d.data >= inicio && d.data <= fim)
    .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  const despesas = despesasLista.reduce((s, d) => s + (Number(d.valor) || 0), 0);
  const lucroBruto = acc.totalVendido - acc.totalCusto;
  const lucro = lucroBruto - despesas;
  return {
    totalVendido: acc.totalVendido,
    totalCusto: acc.totalCusto,
    lucroBruto,
    despesas,
    despesasLista,
    lucro,
    margem: acc.totalVendido > 0 ? (lucro / acc.totalVendido) * 100 : 0,
    temSemCusto: acc.temSemCusto,
    porProduto: Object.values(acc.mapaProduto).sort((a, b) => b.lucro - a.lucro),
    porCliente: Object.values(acc.mapaCliente).sort((a, b) => b.valor - a.valor),
  };
}
function gerarPDFRelatorioPeriodo(titulo, inicio, fim, res, vendas, cadastros, retornarHtml = false) {
  const nomeCli = (id) => (!id || id === "null" ? "🧾 Vendas à vista" : cadastros.clientes.find((c) => c.id === id)?.nome || "—");
  const corL = (n) => (n >= 0 ? "#1E7A45" : "#C0392B");
  const totalCaixas = vendas.reduce((s, v) => s + caixasEquivalentes(v, cadastros.produtos), 0);
  let html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Relatório de Vendas</title><style>body{font-family:Arial;margin:20px}table{width:100%;border-collapse:collapse;margin-bottom:18px}th{background:#1E4A30;color:white;padding:8px;text-align:left}td{padding:7px;border-bottom:1px solid #ddd}.resumo{background:#F0ECD8;padding:12px;border-radius:6px;margin-bottom:18px}h2{margin-top:24px}${BARRA_IMPRESSAO_CSS}</style></head><body>${BARRA_IMPRESSAO_HTML}<h1>🧾 RELATÓRIO DE VENDAS</h1><p><b>${titulo}</b></p>`;
  html += `<div class="resumo"><b>Vendas:</b> ${vendas.length} · <b>Caixas:</b> ${Number(totalCaixas.toFixed(1))} CX<br>
    <b>Vendido:</b> R$ ${res.totalVendido.toFixed(2)} · <b>Custo:</b> R$ ${res.totalCusto.toFixed(2)} ·
    ${res.despesas > 0 ? `<b>Lucro bruto:</b> R$ ${res.lucroBruto.toFixed(2)} · <b>Despesas:</b> R$ ${res.despesas.toFixed(2)}<br>` : ""}<b>Lucro${res.despesas > 0 ? " líquido" : ""}:</b> <span style="color:${corL(res.lucro)}">R$ ${res.lucro.toFixed(2)}</span> (${fmtPct(res.margem)} de margem)</div>`;
  if (res.despesasLista && res.despesasLista.length > 0) {
    html += `<h2>Despesas do período</h2><table><tr><th>Data</th><th>Despesa</th><th>Observação</th><th>Valor</th></tr>`;
    res.despesasLista.forEach((d) => {
      html += `<tr><td>${fmtDate(d.data)}</td><td>${d.nomeTipo || ""}</td><td>${d.obs || ""}</td><td>R$ ${Number(d.valor).toFixed(2)}</td></tr>`;
    });
    html += `</table>`;
  }
  html += `<h2>Por cliente</h2><table><tr><th>Cliente</th><th>Caixas</th><th>Vendido</th><th>Custo</th><th>Lucro</th></tr>`;
  res.porCliente.forEach((g) => {
    html += `<tr><td>${nomeCli(g.chave)}</td><td>${Number(g.caixas.toFixed(1))}</td><td>R$ ${g.valor.toFixed(2)}</td><td>R$ ${g.custo.toFixed(2)}</td><td style="color:${corL(g.lucro)}"><b>R$ ${g.lucro.toFixed(2)}</b></td></tr>`;
  });
  html += `</table><h2>Por produto</h2><table><tr><th>Produto</th><th>Qtd</th><th>V. Unit. médio</th><th>Vendido</th><th>Custo</th><th>Lucro</th></tr>`;
  res.porProduto.forEach((g) => {
    const un = unidadeDoProduto(g.chave, cadastros.produtos);
    const vunit = g.qtd > 0 ? g.valor / g.qtd : 0;
    html += `<tr><td>${g.chave}</td><td>${Number(g.qtd.toFixed(2))} ${un}</td><td>R$ ${vunit.toFixed(2)}</td><td>R$ ${g.valor.toFixed(2)}</td><td>R$ ${g.custo.toFixed(2)}</td><td style="color:${corL(g.lucro)}"><b>R$ ${g.lucro.toFixed(2)}</b></td></tr>`;
  });
  html += `</table>`;
  if (res.temSemCusto) {
    html += `<p style="font-size:12px">⚠️ Parte das vendas entrou sem custo (produto sem compra registrada nem custo médio no cadastro).</p>`;
  }
  html += `</body></html>`;
  if (retornarHtml) return html;
  abrirImpressao(html, `Relatorio-Vendas-${inicio}-a-${fim}.html`);
}
function RelatorioPeriodo({ cadastros, transacoes, modo, dataRef, onMudarData, mesSel, onMudarMes }) {
  const { inicio, fim, titulo } = intervaloPeriodo(modo, dataRef, mesSel);
  const res = calcularLucroPeriodo(transacoes, cadastros, inicio, fim);
  const vendasPeriodo = (transacoes.vendas || []).filter((v) => v.data >= inicio && v.data <= fim);
  const totalCaixas = vendasPeriodo.reduce((s, v) => s + caixasEquivalentes(v, cadastros.produtos), 0);
  const nomeCli = (id) => (!id || id === "null" ? "🧾 Vendas à vista" : cadastros.clientes.find((c) => c.id === id)?.nome || "—");
  const corL = (n) => (n >= 0 ? "#1E7A45" : C.rust);

  return (
    <div>
      {modo === "semana" ? (
        <Field label="Qualquer dia da semana">
          <TextInput type="date" value={dataRef} onChange={(e) => onMudarData(e.target.value)} max={todayISO()} />
        </Field>
      ) : (
        <Field label="Mês">
          <TextInput type="month" value={mesSel} onChange={(e) => onMudarMes(e.target.value)} max={todayISO().slice(0, 7)} />
        </Field>
      )}

      <Card className="mb-3">
        <div className="text-sm font-bold mb-1">{titulo}</div>
        <div className="text-xs mb-2" style={{ color: C.inkSoft }}>
          {vendasPeriodo.length} venda(s) · {Number(totalCaixas.toFixed(1))} CX
        </div>
        <div className="text-sm">Vendido: <b>{fmtMoney(res.totalVendido)}</b> · Custo: <b>{fmtMoney(res.totalCusto)}</b></div>
        {res.despesas > 0 && (
          <div className="text-sm mt-1" style={{ color: C.inkSoft }}>
            Lucro bruto {fmtMoney(res.lucroBruto)} − despesas {fmtMoney(res.despesas)}
          </div>
        )}
        <div className="text-sm mt-1">
          {res.despesas > 0 ? "Lucro líquido" : "Lucro"}: <b style={{ color: corL(res.lucro) }}>{fmtMoney(res.lucro)}</b> ({fmtPct(res.margem)} de margem)
        </div>
      </Card>

      {res.despesasLista.length > 0 && (
        <Card className="mb-3">
          <div className="text-xs uppercase tracking-widest font-bold mb-2" style={{ color: C.inkSoft }}>🧾 Despesas do período</div>
          {res.despesasLista.map((d) => (
            <div key={d.id} className="flex justify-between py-1 text-sm border-b" style={{ borderColor: C.line }}>
              <span>{fmtDate(d.data)} · {d.nomeTipo}{d.obs ? ` (${d.obs})` : ""}</span>
              <b style={{ fontFamily: monoFont }}>{fmtMoney(d.valor)}</b>
            </div>
          ))}
          <div className="flex justify-between mt-2 text-sm font-bold">
            <span>Total de despesas</span>
            <span style={{ fontFamily: monoFont }}>{fmtMoney(res.despesas)}</span>
          </div>
        </Card>
      )}

      <Card className="mb-3">
        <div className="text-sm font-bold mb-2">Por cliente</div>
        {res.porCliente.length === 0 && <p className="text-sm" style={{ color: C.inkSoft }}>Nenhuma venda no período.</p>}
        {res.porCliente.map((g) => (
          <div key={g.chave} className="flex justify-between text-sm py-1 border-b" style={{ borderColor: C.line }}>
            <span>{nomeCli(g.chave)}</span>
            <span>
              {Number(g.caixas.toFixed(1))} CX · {fmtMoney(g.valor)} · <b style={{ color: corL(g.lucro) }}>{fmtMoney(g.lucro)}</b>
            </span>
          </div>
        ))}
      </Card>

      <Card className="mb-3">
        <div className="text-sm font-bold mb-2">Por produto</div>
        {res.porProduto.map((g) => (
          <div key={g.chave} className="flex justify-between text-sm py-1 border-b" style={{ borderColor: C.line }}>
            <span>{g.chave}</span>
            <span>{fmtMoney(g.valor)} · <b style={{ color: corL(g.lucro) }}>{fmtMoney(g.lucro)}</b></span>
          </div>
        ))}
      </Card>

      <BotaoGerarPdfHtml
        gerarHtml={() => gerarPDFRelatorioPeriodo(titulo, inicio, fim, res, vendasPeriodo, cadastros, true)}
        nomeArquivo={`Relatorio-Vendas-${inicio}-a-${fim}.pdf`}
        chave={`periodo|${inicio}|${fim}|${vendasPeriodo.length}`}
        ativo={vendasPeriodo.length > 0}
        className="w-full rounded-lg py-2.5 font-bold text-sm mb-2"
      />
      <button
        onClick={() => gerarPDFRelatorioPeriodo(titulo, inicio, fim, res, vendasPeriodo, cadastros)}
        disabled={vendasPeriodo.length === 0}
        className="w-full rounded-lg py-2.5 font-bold text-sm"
        style={{ background: vendasPeriodo.length > 0 ? C.amber500 : "#3A4A41", color: vendasPeriodo.length > 0 ? C.green900 : C.inkSoft }}
      >
        Imprimir / PDF do período
      </button>
    </div>
  );
}

// Painel de despesas do dia: cadastra os tipos que a pessoa costuma ter
// (aluguel, energia...) e lança o valor de cada uma no dia. O total do dia é
// descontado do lucro do dia (calcularLucroDoDia).
function PainelDespesas({ cadastros, transacoes, dataSelecionada, persistTabelaTransacao, persistTabelaCadastro, showToast }) {
  const tipos = [...(cadastros.tiposDespesa || [])].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"));
  const [novoTipo, setNovoTipo] = useState("");
  const [tipoId, setTipoId] = useState("");
  const [verTipos, setVerTipos] = useState(false); // lista de tipos cadastrados fica escondida por padrão
  const [valor, setValor] = useState("");
  const [obs, setObs] = useState("");
  const [salvando, setSalvando] = useState(false);

  const despesasDoDia = (transacoes.despesas || []).filter((d) => d.data === dataSelecionada);
  const totalDia = despesasDoDia.reduce((s, d) => s + (Number(d.valor) || 0), 0);

  const adicionarTipo = async () => {
    const nome = novoTipo.trim().toUpperCase();
    if (!nome) return;
    if (tipos.some((t) => (t.nome || "").trim().toLowerCase() === nome.toLowerCase())) {
      showToast("Essa despesa já está cadastrada");
      return;
    }
    await persistTabelaCadastro("tiposDespesa", [...tipos, { id: uid(), nome }]);
    setNovoTipo("");
    showToast("Despesa cadastrada");
  };

  const renomearTipo = async (t) => {
    const nome = (window.prompt("Novo nome da despesa:", t.nome) || "").trim().toUpperCase();
    if (!nome || nome === t.nome) return;
    await persistTabelaCadastro("tiposDespesa", tipos.map((x) => (x.id === t.id ? { ...x, nome } : x)));
  };

  const removerTipo = async (t) => {
    if (!window.confirm(`Remover "${t.nome}" da lista de despesas?\n\nOs lançamentos que já usaram esse nome continuam no histórico.`)) return;
    await persistTabelaCadastro("tiposDespesa", tipos.filter((x) => x.id !== t.id));
  };

  const lancar = async () => {
    if (salvando) return;
    const tipo = tipos.find((t) => t.id === tipoId);
    const valorNum = Number(valor);
    if (!tipo || !(valorNum > 0)) return;
    setSalvando(true);
    await persistTabelaTransacao("despesas", [
      { id: uid(), data: dataSelecionada, tipoId: tipo.id, nomeTipo: tipo.nome.toUpperCase(), valor: valorNum, obs },
      ...(transacoes.despesas || []),
    ]);
    setValor("");
    setObs("");
    setSalvando(false);
    showToast("Despesa lançada");
  };

  const apagar = async (d) => {
    if (!window.confirm(`Apagar a despesa "${d.nomeTipo}" de ${fmtMoney(d.valor)}?`)) return;
    await persistTabelaTransacao("despesas", (transacoes.despesas || []).filter((x) => x.id !== d.id));
    showToast("Despesa apagada");
  };

  return (
    <Card className="mb-4">
      <div className="text-xs uppercase tracking-widest font-bold mb-3" style={{ color: C.inkSoft }}>🧾 Despesas</div>

      <Field label="Cadastrar despesa que você costuma ter">
        <div className="flex gap-2">
          <TextInput value={novoTipo} onChange={(e) => setNovoTipo(e.target.value)} placeholder="Ex: Aluguel, Energia, Combustível" />
          <button onClick={adicionarTipo} className="rounded-lg px-3 text-sm font-bold" style={{ background: C.amber500, color: C.green900 }}>
            Adicionar
          </button>
        </div>
      </Field>
      {tipos.length > 0 && (
        <button
          type="button"
          onClick={() => setVerTipos((v) => !v)}
          className="text-xs font-bold mb-3"
          style={{ color: C.inkSoft }}
        >
          {verTipos ? "▲ Ocultar tipos cadastrados" : `▼ Gerenciar tipos cadastrados (${tipos.length})`}
        </button>
      )}
      {verTipos && tipos.length > 0 && (
        <div className="flex flex-col mb-4">
          {tipos.map((t) => (
            <div key={t.id} className="flex items-center justify-between py-2 border-b" style={{ borderColor: C.line }}>
              <span className="text-sm font-bold">{(t.nome || "").toUpperCase()}</span>
              <span className="flex gap-3 text-xs font-bold">
                <button onClick={() => renomearTipo(t)} style={{ color: C.ink }}>Renomear</button>
                <button onClick={() => removerTipo(t)} style={{ color: "#C0392B" }}>Remover</button>
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="text-xs uppercase tracking-widest font-bold mb-2" style={{ color: C.inkSoft }}>
        Lançar despesa de {fmtDate(dataSelecionada)}
      </div>
      {tipos.length === 0 ? (
        <p className="text-xs mb-3" style={{ color: C.inkSoft }}>Cadastre uma despesa acima antes de lançar.</p>
      ) : (
        <>
          <Field label="Despesa">
            <Select value={tipoId} onChange={(e) => setTipoId(e.target.value)}>
              <option value="">Escolha…</option>
              {tipos.map((t) => (
                <option key={t.id} value={t.id}>{(t.nome || "").toUpperCase()}</option>
              ))}
            </Select>
          </Field>
          <Field label="Valor (R$)">
            <TextInput type="number" inputMode="decimal" min="0" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
          </Field>
          <Field label="Observação (opcional)">
            <TextInput value={obs} onChange={(e) => setObs(e.target.value)} />
          </Field>
          <PrimaryButton onClick={lancar} icon={HandCoins} tone="blue" disabled={salvando || !tipoId || !(Number(valor) > 0)}>
            {salvando ? "Salvando…" : "Lançar despesa"}
          </PrimaryButton>
        </>
      )}

      <div className="text-xs uppercase tracking-widest font-bold mt-4 mb-2" style={{ color: C.inkSoft }}>
        Despesas do dia
      </div>
      {despesasDoDia.length === 0 ? (
        <p className="text-xs" style={{ color: C.inkSoft }}>Nenhuma despesa neste dia.</p>
      ) : (
        <>
          {despesasDoDia.map((d) => (
            <div key={d.id} className="flex items-center justify-between py-2 border-b" style={{ borderColor: C.line }}>
              <div>
                <div className="text-sm font-bold">{d.nomeTipo}</div>
                {d.obs && <div className="text-[11px]" style={{ color: C.inkSoft }}>{d.obs}</div>}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-bold" style={{ fontFamily: monoFont }}>{fmtMoney(d.valor)}</span>
                <button onClick={() => apagar(d)} className="text-xs font-bold" style={{ color: "#C0392B" }}>Apagar</button>
              </div>
            </div>
          ))}
          <div className="flex justify-between mt-2 text-sm font-bold">
            <span>Total de despesas do dia</span>
            <span style={{ fontFamily: monoFont }}>{fmtMoney(totalDia)}</span>
          </div>
        </>
      )}
    </Card>
  );
}

function RelatorioVendasTab({ cadastros, transacoes, persistTabelaTransacao, persistVariasTabelasTransacao, persistTabelaCadastro, showToast }) {
  const [dataSelecionada, setDataSelecionada] = useState(todayISO());
  const [modo, setModo] = useState("dia"); // dia | semana | mes
  const [mesSel, setMesSel] = useState(todayISO().slice(0, 7));
  const [despesasAbertas, setDespesasAbertas] = useState(false);

  const vendasDoDia = transacoes.vendas.filter((v) => v.data === dataSelecionada);
  const clientesUnicos = [...new Set(vendasDoDia.map((v) => v.clienteId))].sort((a, b) => {
    const nomeA = cadastros.clientes.find((c) => c.id === a)?.nome || "";
    const nomeB = cadastros.clientes.find((c) => c.id === b)?.nome || "";
    return nomeA.localeCompare(nomeB, "pt-BR");
  });

  const totalQtd = vendasDoDia.reduce(
    (s, v) => s + caixasEquivalentes(v, cadastros.produtos),
    0
  );
  const totalValor = vendasDoDia.reduce((s, v) => s + Number(v.valorFinal || v.valorTotal), 0);
  const totalPago = vendasDoDia.filter((v) => v.status === "Pago").reduce((s, v) => s + Number(v.valorFinal || v.valorTotal), 0);
  const totalPendente = totalValor - totalPago;

  // Compra × venda: custo da mercadoria que saiu em cada venda (PEPS/FIFO do
  // estoque) e o lucro do dia em cima disso.
  const custos = useMemo(
    () => calcularCustoVendas(transacoes, cadastros),
    [transacoes.compras, transacoes.vendas, cadastros.produtos, cadastros.produtores] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const lucroDia = useMemo(
    () => calcularLucroDoDia(transacoes, cadastros, dataSelecionada, custos),
    [custos, dataSelecionada] // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Total exato das compras do dia (quantidade × valor unitário, sem descontos)
  const totalComprado = useMemo(
    () =>
      transacoes.compras
        .filter((c) => c.data === dataSelecionada)
        .reduce((s, c) => s + (Number(c.valorTotal) || 0), 0),
    [transacoes.compras, dataSelecionada]
  );
  const corLucro = (n) => (n >= 0 ? "#6FCF97" : C.rust);

  // Finalizar vendas: junta as vendas de hoje + as de dias anteriores ainda não finalizados (ex.: sábado/domingo
  // pra segunda). Só puxa dias depois da última finalização, pra não arrastar o histórico antigo.
  const diasFinalizadosVendas = transacoes.diasFinalizadosVendas || [];
  const hojeVendas = todayISO();
  const jaFinalizouVendasHoje = diasFinalizadosVendas.includes(hojeVendas);
  // Vendas de hoje + vendas de dias anteriores (a partir de 21/11/2026) que ainda não foram finalizadas.
  // Vendas antigas, antes de 21/11, ficam de fora.
  const INICIO_VENDAS_PENDENTES = "2026-11-21";
  // "fechadaEm" marca a venda que já entrou num fechamento. Venda lançada depois do fechamento
  // (mesmo no mesmo dia) não tem essa marca, então entra no próximo fechamento.
  const vendasParaFinalizar = transacoes.vendas.filter(
    (v) =>
      !v.fechadaEm &&
      (v.data === hojeVendas || (v.data >= INICIO_VENDAS_PENDENTES && v.data < hojeVendas))
  );

  const finalizarVendas = async () => {
    if (jaFinalizouVendasHoje) {
      showToast("As vendas de hoje já foram finalizadas");
      return;
    }
    if (vendasParaFinalizar.length === 0) {
      showToast("Nenhuma venda pra finalizar");
      return;
    }
    try {
      // As vendas que entram passam a ter a data de hoje (a da finalização)
      const ids = new Set(vendasParaFinalizar.map((v) => v.id));
      const nextVendas = transacoes.vendas.map((v) => (ids.has(v.id) ? { ...v, data: hojeVendas, fechadaEm: hojeVendas } : v));
      // Grava primeiro (vendas e dia fechado numa operação só, igual à conferência),
      // pra o fechamento não se perder se o relatório falhar.
      await persistVariasTabelasTransacao({
        vendas: nextVendas,
        diasFinalizadosVendas: [...new Set([...diasFinalizadosVendas, hojeVendas])],
      });
      try {
        const lucroFinal = calcularLucroDoDia({ ...transacoes, vendas: nextVendas }, cadastros, hojeVendas);
        gerarPDFRelatorioVendas(
          nextVendas.filter((v) => v.data === hojeVendas),
          hojeVendas,
          cadastros,
          lucroFinal
        );
        showToast("Vendas finalizadas — relatório gerado");
      } catch (erroPDF) {
        showToast(`Vendas finalizadas, mas o relatório falhou: ${(erroPDF && erroPDF.message) || "tente gerar de novo"}`);
      }
    } catch (erro) {
      showToast(`Erro ao finalizar vendas: ${(erro && erro.message) || "tente de novo"}`);
    }
  };

  const botoesModo = (
    <div className="flex gap-2 mb-3">
      {[["dia", "Dia"], ["semana", "Semana"], ["mes", "Mês"]].map(([k, l]) => (
        <button
          key={k}
          onClick={() => setModo(k)}
          className="flex-1 rounded-lg py-2 text-sm font-bold"
          style={{ background: modo === k ? C.amber500 : C.cardAlt, color: modo === k ? C.green900 : C.ink }}
        >
          {l}
        </button>
      ))}
    </div>
  );

  if (modo !== "dia") {
    return (
      <div>
        {botoesModo}
        <RelatorioPeriodo
          cadastros={cadastros}
          transacoes={transacoes}
          modo={modo}
          dataRef={dataSelecionada}
          onMudarData={setDataSelecionada}
          mesSel={mesSel}
          onMudarMes={setMesSel}
        />
      </div>
    );
  }

  return (
    <div>
      {botoesModo}
      <Card
        className="mb-4"
        style={{ background: jaFinalizouVendasHoje ? C.cardAlt : vendasParaFinalizar.length > 0 ? C.green700 : C.cardAlt }}
      >
        <div
          className="text-sm font-bold mb-1"
          style={{ color: jaFinalizouVendasHoje ? C.green700 : vendasParaFinalizar.length > 0 ? "#fff" : C.ink }}
        >
          {jaFinalizouVendasHoje ? "✅ Vendas de hoje finalizadas" : "Finalizar vendas"}
        </div>
        <div
          className="text-xs mb-3"
          style={{ color: vendasParaFinalizar.length > 0 && !jaFinalizouVendasHoje ? "rgba(255,255,255,0.75)" : C.inkSoft }}
        >
          {jaFinalizouVendasHoje
            ? "O relatório de hoje já foi gerado. Venda nova lançada depois disso entra na próxima finalização."
            : vendasParaFinalizar.length === 0
            ? "Nenhuma venda pendente de finalização."
            : `${vendasParaFinalizar.length} venda(s) entram nesta finalização (incluindo as de dias anteriores que ainda não foram finalizados).`}
        </div>
        {/* Depois de finalizado, o botão fica visível mas inativo, pra ninguém achar que não fez */}
        <button
          onClick={finalizarVendas}
          disabled={jaFinalizouVendasHoje || vendasParaFinalizar.length === 0}
          className="w-full flex items-center justify-center gap-2 rounded-lg py-2.5 font-bold text-sm"
          style={{
            background: jaFinalizouVendasHoje
              ? "#3A4A41"
              : vendasParaFinalizar.length > 0
              ? C.amber500
              : "#3A4A41",
            color: jaFinalizouVendasHoje || vendasParaFinalizar.length === 0 ? C.inkSoft : C.green900,
            cursor: jaFinalizouVendasHoje ? "not-allowed" : undefined,
            opacity: jaFinalizouVendasHoje ? 0.7 : 1,
          }}
        >
          {jaFinalizouVendasHoje ? "✅ Finalizado — relatório já gerado" : "Finalizar vendas e gerar relatório"}
        </button>
      </Card>

      <Field label="Data">
        <TextInput type="date" value={dataSelecionada} onChange={(e) => setDataSelecionada(e.target.value)} max={todayISO()} />
      </Field>

      {vendasDoDia.length === 0 ? (
        <Card>
          <p className="text-sm" style={{ color: C.inkSoft }}>Nenhuma venda registrada nesta data.</p>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 mb-4">
            <Card style={{ background: C.green700 }}>
              <div className="text-xs" style={{ color: C.inkSoft }}>Total do Dia</div>
              <div className="text-lg font-bold" style={{ color: C.amber500, fontFamily: monoFont }}>{fmtMoney(totalValor)}</div>
              <div className="text-xs" style={{ color: C.inkSoft }}>{totalQtd.toFixed(1).replace(/\.0$/, "")} CX · {vendasDoDia.length} venda(s)</div>
            </Card>
            <Card>
              <div className="text-xs" style={{ color: C.inkSoft }}>Pago / Pendente</div>
              <div className="text-sm font-bold" style={{ color: "#6FCF97" }}>{fmtMoney(totalPago)}</div>
              <div className="text-sm font-bold" style={{ color: C.rust }}>{fmtMoney(totalPendente)}</div>
            </Card>
          </div>

          <div className="flex justify-end mb-3">
            <button
              onClick={() => setDespesasAbertas((v) => !v)}
              className="rounded-lg px-4 py-2 text-sm font-bold"
              style={{ background: despesasAbertas ? C.cardAlt : C.amber500, color: despesasAbertas ? C.ink : C.green900 }}
            >
              {despesasAbertas ? "Fechar despesas" : "🧾 Despesa"}
            </button>
          </div>
          {despesasAbertas && (
            <PainelDespesas
              cadastros={cadastros}
              transacoes={transacoes}
              dataSelecionada={dataSelecionada}
              persistTabelaTransacao={persistTabelaTransacao}
              persistTabelaCadastro={persistTabelaCadastro}
              showToast={showToast}
            />
          )}

          {/* ---------- Compra × Venda · Lucro do dia ---------- */}
          <Card style={{ marginBottom: 16 }}>
            <div className="text-xs uppercase tracking-widest font-bold mb-3" style={{ color: C.inkSoft }}>
              💰 Lucro do dia · compra × venda
            </div>
            <div className="mb-3">
              <div className="text-[11px]" style={{ color: C.inkSoft }}>Total comprado no dia</div>
              <div className="text-sm font-bold" style={{ fontFamily: monoFont }}>{fmtMoney(totalComprado)}</div>
            </div>
            <div className="grid grid-cols-3 gap-2 mb-3">
              <div>
                <div className="text-[11px]" style={{ color: C.inkSoft }}>Vendido</div>
                <div className="text-sm font-bold" style={{ fontFamily: monoFont }}>{fmtMoney(lucroDia.totalVendido)}</div>
              </div>
              <div>
                <div className="text-[11px]" style={{ color: C.inkSoft }}>Custo do que foi vendido (PEPS)</div>
                <div className="text-sm font-bold" style={{ fontFamily: monoFont }}>{fmtMoney(lucroDia.totalCusto)}</div>
              </div>
              <div>
                <div className="text-[11px]" style={{ color: C.inkSoft }}>Lucro</div>
                <div className="text-sm font-bold" style={{ fontFamily: monoFont, color: corLucro(lucroDia.lucro) }}>{fmtMoney(lucroDia.lucro)}</div>
                <div className="text-[11px] font-bold" style={{ color: corLucro(lucroDia.lucro) }}>{fmtPct(lucroDia.margem)} de margem</div>
              </div>
            </div>

            {lucroDia.despesasDoDia > 0 && (
              <div className="text-[11px] mb-3" style={{ color: C.inkSoft }}>
                Lucro bruto {fmtMoney(lucroDia.lucroBruto)} − despesas do dia {fmtMoney(lucroDia.despesasDoDia)}
              </div>
            )}
            <div className="text-[11px] font-bold uppercase tracking-wide mb-1" style={{ color: C.inkSoft }}>Por produto</div>
            <div className="flex flex-col">
              {lucroDia.porProduto.map((g) => {
                const unidade = unidadeDoProduto(g.chave, cadastros.produtos);
                const precoMedioVenda = g.qtd > 0 ? g.valor / g.qtd : 0;
                const custoMedio = g.qtd > 0 ? g.custo / g.qtd : 0;
                const margem = g.valor > 0 ? (g.lucro / g.valor) * 100 : 0;
                return (
                  <div key={g.chave} className="py-1.5" style={{ borderBottom: `1px solid ${C.line}` }}>
                    <div className="flex justify-between text-xs font-bold">
                      <span>{g.chave}{g.semCusto ? " ⚠️" : ""}</span>
                      <span style={{ fontFamily: monoFont, color: corLucro(g.lucro) }}>{fmtMoney(g.lucro)} · {fmtPct(margem)}</span>
                    </div>
                    <div className="text-[11px]" style={{ color: C.inkSoft, fontFamily: monoFont }}>
                      {Number(g.qtd.toFixed(2))} {unidade} · venda {fmtMoney(precoMedioVenda)} · compra {fmtMoney(custoMedio)} /{unidade}
                    </div>
                    {g.datasCompra.length > 0 && (
                      <div className="text-[11px]" style={{ color: C.inkSoft }}>
                        custo da {textoDatasCompra(g.datasCompra, dataSelecionada)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="text-[11px] mt-3" style={{ color: C.inkSoft }}>
              Lucro do dia = o que foi vendido neste dia menos o que você pagou, nas compras anteriores, pela mercadoria que saiu. O que entrou primeiro no estoque sai primeiro. Produtor de comissão entra com a % dele sobre a venda.
            </div>
            {lucroDia.temSemCusto && (
              <div className="text-[11px] mt-2 p-2 rounded" style={{ background: C.amberSoft, color: C.ink }}>
                ⚠️ Produto marcado não tem nenhuma compra registrada nem "Custo méd." no cadastro, então parte da venda entrou sem custo e o lucro dele está maior do que o real. Preencha o Custo méd. em Cadastros → Produtos.
              </div>
            )}
          </Card>

          {clientesUnicos.map((clienteId) => {
            const cliente = cadastros.clientes.find((c) => c.id === clienteId);
            const vendasCliente = vendasDoDia
              .filter((v) => v.clienteId === clienteId)
              .sort((a, b) => (a.produto || "").localeCompare(b.produto || "", "pt-BR"));
            const totalCliente = vendasCliente.reduce((s, v) => s + Number(v.valorFinal || v.valorTotal), 0);
            const lucroCliente = lucroDia.porCliente.find((g) => g.chave === clienteId)?.lucro || 0;

            return (
              <Card key={clienteId} style={{ marginBottom: 12 }}>
                <div className="flex items-center justify-between mb-2">
                  <div className="font-bold text-sm" style={{ color: C.blue600 }}>👤 {cliente?.nome || "—"}</div>
                  <div className="text-right">
                    <div className="text-xs font-bold" style={{ fontFamily: monoFont, color: C.inkSoft }}>{fmtMoney(totalCliente)}</div>
                    <div className="text-[11px] font-bold" style={{ fontFamily: monoFont, color: corLucro(lucroCliente) }}>lucro {fmtMoney(lucroCliente)}</div>
                  </div>
                </div>
                {vendasCliente.map((v) => {
                  const unidadeV = unidadeDoProduto(v.produto, cadastros.produtos);
                  const mostrarCxV = unidadeV !== "CX" && Number(v.quantidadeCaixas) > 0;
                  return (
                  <div key={v.id} className="text-xs mb-1 flex justify-between" style={{ color: C.inkSoft }}>
                    <span>{v.produto} - {v.quantidade} {unidadeV}{mostrarCxV && ` (${v.quantidadeCaixas} CX)`} · {v.status}</span>
                    <span style={{ fontFamily: monoFont }}>{fmtMoney(v.valorFinal || v.valorTotal)}</span>
                  </div>
                  );
                })}
              </Card>
            );
          })}

          <BotaoPdfRelatorioVendas
            vendasDoDia={vendasDoDia}
            dataSelecionada={dataSelecionada}
            cadastros={cadastros}
            lucroDia={lucroDia}
          />
          <button
            onClick={() => gerarPDFRelatorioVendas(vendasDoDia, dataSelecionada, cadastros, lucroDia)}
            className="w-full px-4 py-3 rounded-lg font-bold text-sm mt-2"
            style={{ background: C.amber500, color: C.ink }}
          >
            🖨️ Imprimir Relatório de Vendas
          </button>
        </>
      )}
    </div>
  );
}

function SeloCancelado({ em }) {
  let quando = "";
  if (em) {
    const d = new Date(em);
    if (!isNaN(d)) {
      quando = ` · ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
    }
  }
  return (
    <span
      className="text-[10px] font-bold px-1.5 py-0.5 rounded"
      style={{ background: C.rust, color: "white", letterSpacing: 0.5, textDecoration: "none" }}
    >
      CANCELADA{quando}
    </span>
  );
}

// Lista dos produtos já adicionados ao lote (antes de registrar). Cada linha
// tem × pra tirar da lista. Não grava nada — só mostra.
function ItensPendentes({ cabecalho, itens, onRemover, totalTexto }) {
  if (!itens.length) return null;
  return (
    <div className="mb-3 rounded-lg p-3" style={{ background: C.cardAlt, border: `1px solid ${C.line}` }}>
      <div className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: C.inkSoft }}>
        {cabecalho}
      </div>
      <div className="flex flex-col gap-2">
        {itens.map((it) => (
          <div key={it.id} className="flex items-start justify-between gap-2">
            <div className="flex-1">
              <div className="text-sm font-bold">{it.titulo}</div>
              <div className="text-xs" style={{ color: C.inkSoft, fontFamily: monoFont }}>{it.detalhe}</div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold" style={{ fontFamily: monoFont }}>{it.valor}</span>
              <button
                onClick={() => onRemover(it.id)}
                className="text-sm font-bold px-1"
                style={{ color: C.rust }}
                aria-label="Tirar esse produto da lista"
              >
                ×
              </button>
            </div>
          </div>
        ))}
      </div>
      {totalTexto && (
        <div className="text-sm font-bold mt-2" style={{ color: C.blue600, fontFamily: monoFont }}>{totalTexto}</div>
      )}
    </div>
  );
}

function FormCompra({ cadastros, transacoes, transacoesTodas, persistCadastros, persistTabelaCadastro, persistTransacoes, showToast, setRecibo }) {
  const [produtorId, setProdutorId] = useState(cadastros.produtores[0]?.id || "");
  const [clienteDestino, setClienteDestino] = useState(cadastros.clientes[0]?.id || "");
  const [produto, setProduto] = useState(cadastros.produtos[0]?.nome || "");
  const [quantidade, setQuantidade] = useState("");
  const [valorUnit, setValorUnit] = useState("");
  const [cargueiro, setCargueiro] = useState("");
  const [quantidadeCaixas, setQuantidadeCaixas] = useState("");
  const [ultimaCompra, setUltimaCompra] = useState(null);
  // Produtos já adicionados ao lote desta compra (cada um vira uma compra).
  const [itensLote, setItensLote] = useState([]);
  // Já abre marcado: quem usa o app compra pro estoque e depois vende.
  // Compra direta pra uma empresa (ex.: aumento de pedido) é exceção — aí
  // desmarca e escolhe a empresa.
  const [isEstoque, setIsEstoque] = useState(true);
  const [view, setView] = useState("registrar");
  const [editandoId, setEditandoId] = useState(null);
  const [editQtd, setEditQtd] = useState("");
  const [editValor, setEditValor] = useState("");
  const [expandidoDestino, setExpandidoDestino] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [mostrarMaisOpcoes, setMostrarMaisOpcoes] = useState(false);
  const [mostrarMaisAcoes, setMostrarMaisAcoes] = useState(false);
  // Data que a lista "Minhas Compras" mostra pra editar/excluir — antes era
  // sempre hoje, então a compra de ontem "desaparecia" no dia seguinte e não
  // dava pra corrigir quantidade/valor na conferência do dia depois.
  const [dataFiltro, setDataFiltro] = useState(todayISO());

  // Conferente fixo por empresa: quando muda o cliente destino, se essa empresa
  // tem um conferente vinculado em Contas → Gerenciar Acesso, já pré-seleciona
  // ele sozinho. Compra Para Estoque não tem empresa, então não auto-preenche.
  useEffect(() => {
    if (isEstoque || !clienteDestino) return;
    const equipe = normalizarEquipe(cadastros.compradoresVendedores);
    const fixo = equipe.find(
      (e) => e.funcao === "conferente" && (e.clientesIds || []).includes(clienteDestino)
    );
    if (fixo) setCargueiro(fixo.nome);
  }, [clienteDestino, isEstoque]); // eslint-disable-line react-hooks/exhaustive-deps

  // Produtor de comissão sempre entra pro estoque geral — é de lá que a venda
  // (e a comissão calculada em cima dela) vai consumir, via FIFO por produto.
  useEffect(() => {
    const p = cadastros.produtores.find((p) => p.id === produtorId);
    if (p?.pagamento === "COMISSAO") setIsEstoque(true);
  }, [produtorId]); // eslint-disable-line react-hooks/exhaustive-deps

  const total = (Number(quantidade) || 0) * (Number(valorUnit) || 0);

  // Calcula desconto de 1.63% se produtor tem marcado desconto de fundo rural
  const produtorSelecionado = cadastros.produtores.find((p) => p.id === produtorId);
  const temDesconto = produtorSelecionado?.temDescontoFundoRural; // Desconto conforme configuração
  const desconto = temDesconto ? total * 0.0163 : 0;
  const valorFinal = total - desconto;
  // Produtor de comissão: a compra entra sem valor (só quantidade/caixas pro
  // estoque) — o que ele recebe é calculado depois em cima do que for vendido,
  // na tela de Comissões, e não aqui na compra.
  const ehComissao = produtorSelecionado?.pagamento === "COMISSAO";

  const addProdutor = async (dados) => {
    const novo = { id: uid(), codigo: Date.now() % 100000, ...dados };
    await persistTabelaCadastro("produtores", [...cadastros.produtores, novo]);
    setProdutorId(novo.id);
  };
  const addProduto = async (dados) => {
    const novo = {
      id: uid(),
      codigo: Date.now() % 100000,
      nome: dados.nome,
      unidade: dados.unidade,
      custoMedio: 0,
      precoVenda: 0,
      estoqueMinimo: 0,
    };
    await persistTabelaCadastro("produtos", [...cadastros.produtos, novo]);
    setProduto(novo.nome);
  };

  // Conferente/cargueiro guarda o NOME direto (não um ID de cadastro separado —
  // isso elimina a dependência de uma coluna nova que não persistia no backend).
  // Cadastrar aqui já vincula a empresa atual (clienteDestino) automaticamente.
  const addCargueiro = async (nome) => {
    const nomeLimpo = nome.trim().toUpperCase();
    if (!nomeLimpo) return;
    const equipeAtual = normalizarEquipe(cadastros.compradoresVendedores);
    const novo = {
      id: uid(),
      nome: nomeLimpo,
      funcao: "conferente",
      clientesIds: isEstoque ? [] : [clienteDestino],
    };
    await persistTabelaCadastro("compradoresVendedores", [...equipeAtual, novo]);
    setCargueiro(nomeLimpo);
  };

  // Lote da compra: produtor, empresa destino, conferente e Para Estoque valem
  // pra todos os produtos da lista. Cada produto vira uma compra própria.
  const linhaAtualCompra = { produtorId, produto, quantidade, valorUnit, quantidadeCaixas, comissao: ehComissao };
  const linhaCompraValida = (l) =>
    !!l.produtorId &&
    !!l.produto &&
    Number(l.quantidade) > 0 &&
    (l.comissao || Number(l.valorUnit) > 0) &&
    !avisoConversaoCaixa(l.produto, l.quantidadeCaixas, cadastros.produtos);
  const linhaCompraTocada = (l) => !!(l.quantidade || l.valorUnit || l.quantidadeCaixas);
  const atualCompraValida = linhaCompraValida(linhaAtualCompra);
  const valoresDaLinhaCompra = (l) => {
    const tot = l.comissao ? 0 : (Number(l.quantidade) || 0) * (Number(l.valorUnit) || 0);
    const produtorDaLinha = cadastros.produtores.find((p) => p.id === l.produtorId);
    const desc = l.comissao || !produtorDaLinha?.temDescontoFundoRural ? 0 : tot * 0.0163;
    return { total: tot, desconto: desc, valorFinal: tot - desc };
  };
  const detalheLinhaCompra = (l) => {
    const un = unidadeDoProduto(l.produto, cadastros.produtos);
    const cx = un !== "CX" && Number(l.quantidadeCaixas) > 0 ? ` (${l.quantidadeCaixas} CX)` : "";
    const preco = l.comissao ? "" : ` × ${fmtMoney(l.valorUnit)}`;
    const nomeProd = cadastros.produtores.find((p) => p.id === l.produtorId)?.nome || "—";
    return `${nomeProd} · ${Number(l.quantidade)} ${un}${cx}${preco}`;
  };
  const nomeClienteDestino = cadastros.clientes.find((c) => c.id === clienteDestino)?.nome || "";
  const quantidadeLancarCompra = itensLote.length + (atualCompraValida ? 1 : 0);
  const faltaLinhaCompra = (l) => {
    if (!l.produtorId) return "escolha o produtor";
    if (!l.produto) return "escolha o produto";
    if (!(Number(l.quantidade) > 0)) return "informe a quantidade";
    if (!l.comissao && !(Number(l.valorUnit) > 0)) return "informe o valor";
    return avisoConversaoCaixa(l.produto, l.quantidadeCaixas, cadastros.produtos);
  };
  const motivoCompra = linhaCompraTocada(linhaAtualCompra) && !atualCompraValida ? faltaLinhaCompra(linhaAtualCompra) : null;

  const adicionarItemCompra = () => {
    if (!atualCompraValida) {
      showToast(faltaLinhaCompra(linhaAtualCompra) || "Preencha produto, quantidade e valor");
      return;
    }
    setItensLote((lista) => [
      ...lista,
      { id: uid(), produtorId, comissao: ehComissao, produto, quantidade: Number(quantidade), valorUnit: Number(valorUnit) || 0, quantidadeCaixas: Number(quantidadeCaixas) || 0 },
    ]);
    setQuantidade("");
    setValorUnit("");
    setQuantidadeCaixas("");
  };

  const removerItemCompra = (id) => setItensLote((lista) => lista.filter((l) => l.id !== id));

  const salvar = async () => {
    if (salvando) return; // trava contra duplo clique enquanto ainda está salvando
    if (!isEstoque && !clienteDestino) {
      showToast("Escolha cliente ou marque Para Estoque");
      return;
    }
    const lista = [...itensLote];
    if (atualCompraValida) {
      lista.push({ id: uid(), produtorId, comissao: ehComissao, produto, quantidade: Number(quantidade), valorUnit: Number(valorUnit) || 0, quantidadeCaixas: Number(quantidadeCaixas) || 0 });
    } else if (linhaCompraTocada(linhaAtualCompra)) {
      // Antes de salvar, o que está digitado no produto atual precisa estar completo.
      showToast(`Falta ${faltaLinhaCompra(linhaAtualCompra)} (ou apague os valores do produto atual)`);
      return;
    }
    if (lista.length === 0) {
      showToast("Escolha o produto, a quantidade e o preço");
      return;
    }
    setSalvando(true);
    const novas = lista.map((l) => {
      const v = valoresDaLinhaCompra(l);
      return {
        id: uid(),
        data: todayISO(),
        produtorId: l.produtorId,
        clienteDestino: isEstoque ? "ESTOQUE" : clienteDestino,
        paraEstoque: isEstoque,
        produto: l.produto,
        cargueiro,
        quantidade: l.quantidade,
        quantidadeCaixas: l.quantidadeCaixas,
        valorUnit: l.comissao ? 0 : l.valorUnit,
        valorTotal: v.total,
        desconto: v.desconto,
        valorFinal: v.valorFinal,
        entregaConfirmada: false,
        quantidadeRecebida: null,
        divergencia: null,
      };
    });
    await persistTransacoes({ ...transacoes, compras: [...novas, ...transacoes.compras] });
    setItensLote([]);
    setQuantidade("");
    setQuantidadeCaixas("");
    setValorUnit("");
    setCargueiro("");
    setIsEstoque(true);
    setUltimaCompra(novas[novas.length - 1]);
    setSalvando(false);
    showToast(novas.length > 1 ? `${novas.length} compras registradas` : "Compra registrada");
  };

  const editarCompra = async (compraId) => {
    if (!editQtd || !editValor) return;
    const novaQtd = Number(editQtd);
    const novoValor = Number(editValor);
    const novoTotal = novaQtd * novoValor;
    const nextCompras = transacoes.compras.map((c) =>
      c.id === compraId 
        ? { ...c, quantidade: novaQtd, valorUnit: novoValor, valorTotal: novoTotal, valorFinal: novoTotal - (c.desconto || 0) }
        : c
    );
    await persistTransacoes({ ...transacoes, compras: nextCompras });
    setEditandoId(null);
    setEditQtd("");
    setEditValor("");
    showToast("✅ Compra atualizada!");
  };

  // Lista completa (inclusive canceladas) — só "Minhas Compras" mostra as canceladas.
  const comprasTodas = (transacoesTodas || transacoes).compras || [];
  // Lista do dia: as compras do dia escolhido + as de dias anteriores ainda não finalizados (ex.: pedido de sábado
  // pra segunda). Elas ficam aparecendo em "hoje" até a finalização; depois que finalizam, saem dessa lista.
  const diasFinalizadosCompras = (transacoesTodas || transacoes).diasFinalizados || [];
  const compraNaLista = (c) =>
    c.data === dataFiltro ||
    (dataFiltro === todayISO() &&
      c.clienteDestino !== "ESTOQUE" &&
      !c.cancelada &&
      !c.fechadaEm && // compra já fechada num fechamento nunca volta como pendente
      c.data < dataFiltro &&
      !diasFinalizadosCompras.includes(c.data));

  const cancelarCompra = async (compra) => {
    // Cancelar NÃO apaga a compra: ela continua aparecendo aqui em "Minhas
    // Compras" marcada como CANCELADA, mas sai de tudo que soma/imprime:
    // Requisição, Conferência, Folha de Pedido/Carga, Estoque e Conta Corrente do fornecedor.
    const unidadeCompra = unidadeDoProduto(compra.produto, cadastros.produtos);
    const jaFinalizado = (transacoes.diasFinalizados || []).includes(compra.data);
    const aviso = compra.entregaConfirmada
      ? `Essa compra já foi conferida${jaFinalizado ? " e o dia já foi finalizado" : ""}. Confirma cancelar mesmo assim?\n\n${compra.produto} · ${compra.quantidade} ${unidadeCompra}\n\nEla continua na lista, marcada como CANCELADA.`
      : `Cancelar esta compra?\n\n${compra.produto} · ${compra.quantidade} ${unidadeCompra}\n\nEla continua na lista, marcada como CANCELADA.`;
    const confirmado = window.confirm(aviso);
    if (!confirmado) return;

    const nextCompras = comprasTodas.map((c) =>
      c.id === compra.id ? { ...c, cancelada: true, canceladaEm: new Date().toISOString() } : c
    );
    await persistTransacoes({ ...transacoes, compras: nextCompras });
    showToast("Compra cancelada");
  };

  return (
    <>
      <Card>
        {view === "registrar" ? (
          <div className="flex justify-end mb-2">
            <button
              onClick={() => setMostrarMaisAcoes((v) => !v)}
              className="text-xs font-bold flex items-center gap-1"
              style={{ color: C.inkSoft }}
            >
              Mais ações
              <ChevronRight size={14} style={{ transform: mostrarMaisAcoes ? "rotate(90deg)" : "none", transition: "transform 0.15s" }} />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setView("registrar")}
            className="flex items-center gap-1 text-sm font-bold mb-3"
            style={{ color: C.inkSoft }}
          >
            <ChevronRight size={16} style={{ transform: "rotate(180deg)" }} />
            Voltar ao registro
          </button>
        )}
        {view === "registrar" && mostrarMaisAcoes && (
          <div className="grid grid-cols-2 gap-2 mb-4">
            <button onClick={() => setView("requisicao")} className="px-3 py-2.5 rounded text-xs font-bold" style={{ background: C.cardAlt, color: C.ink }}>📋 Requisição</button>
            <button onClick={() => setView("folha-pedido")} className="px-3 py-2.5 rounded text-xs font-bold" style={{ background: C.cardAlt, color: C.ink }}>📄 Folha Pedido</button>
            <button onClick={() => setView("folha-carga")} className="px-3 py-2.5 rounded text-xs font-bold" style={{ background: C.cardAlt, color: C.ink }}>📦 Folha Carga</button>
            <button onClick={() => setView("relatorio-mensal")} className="px-3 py-2.5 rounded text-xs font-bold" style={{ background: C.cardAlt, color: C.ink }}>📅 Relatório Mensal</button>
          </div>
        )}

        {view === "registrar" && (
          <>
      <Field label="Produtor">
        <SelectBusca itens={[...cadastros.produtores].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"))} value={produtorId} onChange={(e) => setProdutorId(e.target.value)} placeholder="Escolha o produtor…" />
        <QuickAddProdutor onAdd={addProdutor} />
      </Field>
      <div className="mb-3 p-2 rounded" style={{ background: C.amberSoft }}>
        <label className="flex items-center gap-2" style={{ cursor: ehComissao ? "default" : "pointer" }}>
          <input
            type="checkbox"
            checked={isEstoque}
            disabled={ehComissao}
            onChange={(e) => setIsEstoque(e.target.checked)}
          />
          <span style={{ color: C.ink }}>📦 Para Estoque? (compra pra um cliente NÃO marca isso)</span>
        </label>
        {ehComissao && (
          <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
            🔒 Fixo pra Estoque — produtor de comissão sempre entra pelo estoque geral.
          </div>
        )}
      </div>
      <Field label="Para Quem (Cliente Destino)">
        <Select 
          value={clienteDestino} 
          onChange={(e) => setClienteDestino(e.target.value)}
          disabled={isEstoque}
        >
          {[...cadastros.clientes].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR")).map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </Select>
        {!isEstoque && clienteDestino && !normalizarEquipe(cadastros.compradoresVendedores).some(
          (e) => e.funcao === "conferente" && (e.clientesIds || []).includes(clienteDestino)
        ) && (
          <div className="text-xs mt-1 p-2 rounded" style={{ background: C.amberSoft, color: C.rust }}>
            ⚠️ Este cliente não tem conferente vinculado no cadastro — a compra vai ficar sem conferente até você escolher um manualmente em "Mais opções", ou vincular em Contas → Gerenciar Acesso.
          </div>
        )}
      </Field>
      <Field label="Produto">
        <Select value={produto} onChange={(e) => setProduto(e.target.value)}>
          {[...cadastros.produtos].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR")).map((p) => (
            <option key={p.id} value={p.nome}>
              {p.nome}
            </option>
          ))}
        </Select>
        <QuickAddProduto onAdd={addProduto} />
      </Field>
      <div className={ehComissao ? "grid grid-cols-1 gap-3" : "grid grid-cols-2 gap-3"}>
        <Field label="Quantidade">
          <TextInput
            type="number"
            inputMode="decimal"
            min="0"
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
            placeholder="0"
          />
        </Field>
        {!ehComissao && (
          <Field label="Valor Unit. (R$)">
            <TextInput
              type="number"
              inputMode="decimal"
              min="0"
              value={valorUnit}
              onChange={(e) => setValorUnit(e.target.value)}
              placeholder="0,00"
            />
          </Field>
        )}
      </div>
      {unidadeDoProduto(produto, cadastros.produtos) !== "CX" && (
        <Field label={`Quantas Caixas deram esses ${quantidade || "0"} ${unidadeDoProduto(produto, cadastros.produtos) === "KG" ? "quilos" : "unidades"}?`}>
          <TextInput
            type="number"
            inputMode="decimal"
            min="0"
            value={quantidadeCaixas}
            onChange={(e) => setQuantidadeCaixas(e.target.value)}
            placeholder="Ex: 10"
          />
          <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
            O valor da compra continua sendo calculado pelos {unidadeDoProduto(produto, cadastros.produtos) === "KG" ? "quilos" : "unidades"} reais acima — isso aqui é só pra contar certo nas caixas de carga.
          </div>
        </Field>
      )}
      {ehComissao ? (
        <div style={{ backgroundColor: C.cardAlt, padding: "12px", borderRadius: "8px", marginBottom: "16px" }}>
          <div className="text-sm font-bold" style={{ color: C.ink }}>
            💰 Produtor de Comissão — compra sem valor
          </div>
          <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
            Só entra a quantidade pro estoque. O valor a pagar é calculado depois, em cima do que for vendido (aba Comissões).
          </div>
        </div>
      ) : (
        <div style={{ backgroundColor: C.cardAlt, padding: "12px", borderRadius: "8px", marginBottom: "16px" }}>
          <div className="text-sm font-bold mb-2" style={{ color: C.ink }}>
            Subtotal: <span style={{ fontFamily: monoFont }}>{fmtMoney(total)}</span>
          </div>
          {desconto > 0 && (
            <div className="text-sm mb-2" style={{ color: C.amber500 }}>
              Desconto (-1.63%): <span style={{ fontFamily: monoFont }}>{fmtMoney(desconto)}</span>
            </div>
          )}
          <div className="text-sm font-bold" style={{ color: C.green700 }}>
            Total a Pagar: <span style={{ fontFamily: monoFont }}>{fmtMoney(valorFinal)}</span>
          </div>
        </div>
      )}

      <button
        onClick={adicionarItemCompra}
        className="w-full mb-3 py-2 rounded-lg text-xs font-bold"
        style={{ border: `1.5px dashed ${C.green700}`, color: C.green700, opacity: atualCompraValida ? 1 : 0.55 }}
      >
        ＋ Adicionar outro produto desta compra ({itensLote.length} na lista)
      </button>
      <ItensPendentes
        cabecalho={`Lista desta compra · ${isEstoque ? "Para Estoque" : nomeClienteDestino || "sem empresa"}`}
        itens={itensLote.map((l) => ({
          id: l.id,
          titulo: l.produto,
          detalhe: detalheLinhaCompra(l),
          valor: l.comissao ? "—" : fmtMoney(valoresDaLinhaCompra(l).valorFinal),
        }))}
        onRemover={removerItemCompra}
        totalTexto={itensLote.length ? `Total da lista: ${fmtMoney(itensLote.reduce((soma, l) => soma + valoresDaLinhaCompra(l).valorFinal, 0))}` : ""}
      />

      <button
        onClick={() => setMostrarMaisOpcoes((v) => !v)}
        className="w-full flex items-center justify-between px-1 py-2 mb-2"
      >
        <span className="text-xs font-bold uppercase tracking-wide" style={{ color: C.inkSoft }}>
          Mais opções (conferente)
        </span>
        <ChevronRight
          size={16}
          style={{ color: C.inkSoft, transform: mostrarMaisOpcoes ? "rotate(90deg)" : "none", transition: "transform 0.15s" }}
        />
      </button>
      {mostrarMaisOpcoes && (
        <div className="mb-3">
          {produtorSelecionado && (
            <div className="mb-3 p-2 rounded-lg" style={{ background: produtorSelecionado.temCNPJ ? "#E8F5E9" : "#FFEBEE" }}>
              <div className="text-xs font-bold" style={{ color: produtorSelecionado.temCNPJ ? "#2E7D32" : "#C62828" }}>
                {produtorSelecionado.temCNPJ ? "✓ Produtor com CNPJ" : "⚠ Produtor sem CNPJ (CPF)"}
              </div>
              {temDesconto && (
                <div className="text-xs mt-1" style={{ color: "#C62828" }}>
                  Desconto Fundo Rural de 1.63% será aplicado
                </div>
              )}
              <div className="text-xs mt-1" style={{ color: "#555" }}>
                Pagamento: {produtorSelecionado.pagamento || "não definido"}
                {produtorSelecionado.pagamento === "BOLETO"
                  ? " — não gera vale na Finalização"
                  : " — gera vale na Finalização"}
              </div>
            </div>
          )}
          <Field label="Cargueiro / Conferente">
            <Select value={cargueiro} onChange={(e) => setCargueiro(e.target.value)}>
              <option value="">Selecione um conferente</option>
              {normalizarEquipe(cadastros.compradoresVendedores)
                .filter((e) => e.funcao === "conferente")
                .sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"))
                .map((e) => (
                  <option key={e.id} value={e.nome}>
                    {e.nome}
                  </option>
                ))}
            </Select>
            <QuickAddInline placeholder="Nome do novo conferente" onAdd={addCargueiro} />
            <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
              {!isEstoque &&
              clienteDestino &&
              normalizarEquipe(cadastros.compradoresVendedores).some(
                (e) => e.funcao === "conferente" && (e.clientesIds || []).includes(clienteDestino) && e.nome === cargueiro
              )
                ? "🔒 Fixo pra esta empresa — pré-selecionado automaticamente."
                : "O conferente selecionado é quem vai conferir essa entrega — quando ele entrar como Conferente com esse mesmo nome, só essa carga aparece pra ele."}
            </div>
          </Field>
        </div>
      )}

      <PrimaryButton
        onClick={salvar}
        icon={ArrowDownCircle}
        tone="green"
        disabled={salvando}
      >
        {salvando ? "Salvando…" : quantidadeLancarCompra > 1 ? `Registrar ${quantidadeLancarCompra} compras` : "Registrar Compra"}
      </PrimaryButton>
      {motivoCompra && (
        <div className="text-xs mt-2 font-bold" style={{ color: C.rust }}>Falta: {motivoCompra}</div>
      )}
      {ultimaCompra && setRecibo && (
        <button
          onClick={() => setRecibo({ tipo: "compra", item: ultimaCompra })}
          className="w-full text-center text-xs font-bold mt-3"
          style={{ color: C.amber500 }}
        >
          Imprimir pedido desta compra
        </button>
      )}

      <SectionTitle icon={Package} style={{ marginTop: 20 }}>Minhas Compras</SectionTitle>

      <Field label="Ver / editar compras deste dia">
        <TextInput
          type="date"
          value={dataFiltro}
          onChange={(e) => setDataFiltro(e.target.value)}
          max={todayISO()}
        />
        <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
          {dataFiltro === todayISO()
            ? "Mostrando hoje. Troque a data pra ver e corrigir compras de dias anteriores (ex: na conferência de segunda-feira)."
            : `Mostrando ${fmtDate(dataFiltro)}.`}
        </div>
      </Field>

      {comprasTodas.filter((c) => compraNaLista(c) && !c.cancelada).length === 0 && comprasTodas.filter((c) => c.data === dataFiltro && c.cancelada).length === 0 ? (
        <Card>
          <p className="text-sm" style={{ color: C.inkSoft }}>
            {dataFiltro === todayISO() ? "Nenhuma compra registrada hoje." : `Nenhuma compra registrada em ${fmtDate(dataFiltro)}.`}
          </p>
        </Card>
      ) : (
        (() => {
          // Cancelados ficam de fora da lista; vão pra seção 'Canceladas' no fim.
          const comprasHojeTodas = comprasTodas.filter((c) => compraNaLista(c) && !c.cancelada);
          const canceladasHoje = comprasTodas.filter((c) => c.data === dataFiltro && c.cancelada);
          // Agrupa por destino (ESTOQUE fica sempre em primeiro, depois clientes em ordem alfabética)
          const gruposDestino = [...new Set(comprasHojeTodas.map((c) => c.clienteDestino))].sort((a, b) => {
            if (a === "ESTOQUE") return -1;
            if (b === "ESTOQUE") return 1;
            const nomeA = cadastros.clientes.find((cl) => cl.id === a)?.nome || "";
            const nomeB = cadastros.clientes.find((cl) => cl.id === b)?.nome || "";
            return nomeA.localeCompare(nomeB, "pt-BR");
          });

          return (
            <>
            <div className="flex flex-col gap-3">
              {gruposDestino.map((destinoId) => {
                const isEstoqueGrupo = destinoId === "ESTOQUE";
                const cliente = isEstoqueGrupo ? null : cadastros.clientes.find((cl) => cl.id === destinoId);
                const comprasDoGrupo = comprasHojeTodas.filter((c) => c.clienteDestino === destinoId);
                // Fornecedores em ordem alfabética também
                const produtoresDoGrupo = [...new Set(comprasDoGrupo.map((c) => c.produtorId))].sort((a, b) => {
                  const nomeA = cadastros.produtores.find((p) => p.id === a)?.nome || "";
                  const nomeB = cadastros.produtores.find((p) => p.id === b)?.nome || "";
                  return nomeA.localeCompare(nomeB, "pt-BR");
                });

                const aberto = expandidoDestino === destinoId || gruposDestino.length === 1;

                return (
                  <div key={destinoId}>
                    <button
                      onClick={() => setExpandidoDestino(aberto && gruposDestino.length > 1 ? null : destinoId)}
                      className="w-full font-bold mb-2 p-2.5 rounded flex items-center justify-between gap-1.5"
                      style={{
                        background: isEstoqueGrupo ? C.green700 : C.blue600,
                        color: isEstoqueGrupo ? C.ink : "white",
                      }}
                    >
                      <span>{isEstoqueGrupo ? "📦 COMPRA PARA ESTOQUE" : `👤 ${cliente?.nome || "—"}`}</span>
                      <span className="flex items-center gap-1.5 text-xs font-bold" style={{ opacity: 0.9 }}>
                        {(() => {
                          const ativas = comprasDoGrupo.filter(naoCancelada).length;
                          const canceladas = comprasDoGrupo.length - ativas;
                          return `${ativas} ${ativas === 1 ? "item" : "itens"}${canceladas ? ` · ${canceladas} cancelada${canceladas > 1 ? "s" : ""}` : ""}`;
                        })()}
                        <ChevronRight
                          size={16}
                          style={{ transform: aberto ? "rotate(90deg)" : "none", transition: "transform 0.15s" }}
                        />
                      </span>
                    </button>
                    {aberto && (
                    <div className="flex flex-col gap-2">
                      {produtoresDoGrupo.map((produtorId) => {
                        const produtor = cadastros.produtores.find((p) => p.id === produtorId);
                        // Dentro de cada fornecedor, produtos em ordem alfabética (A-Z) pra achar mais fácil
                        const comprasDoFornecedor = comprasDoGrupo
                          .filter((c) => c.produtorId === produtorId)
                          .sort((a, b) => (a.produto || "").localeCompare(b.produto || "", "pt-BR"));

                        return (
                          <Card key={produtorId} style={{ background: C.cardAlt }}>
                            <div className="text-xs font-bold mb-2 uppercase tracking-wide" style={{ color: C.green700 }}>
                              {produtor?.nome || "—"}
                            </div>
                            <div className="flex flex-col gap-2">
                              {comprasDoFornecedor.map((c, idx) => {
                                if (editandoId === c.id) {
                                  return (
                                    <div
                                      key={c.id}
                                      className="p-2 rounded"
                                      style={{ background: C.amberSoft }}
                                    >
                                      <div className="mb-2 font-bold text-xs">Editando: {c.produto}</div>
                                      <Field label="Quantidade">
                                        <TextInput type="number" value={editQtd} onChange={(e) => setEditQtd(e.target.value)} placeholder={c.quantidade} />
                                      </Field>
                                      <Field label="Valor Unit (R$)">
                                        <TextInput type="number" value={editValor} onChange={(e) => setEditValor(e.target.value)} placeholder={c.valorUnit} />
                                      </Field>
                                      <div className="flex gap-3">
                                        <button onClick={() => editarCompra(c.id)} className="text-xs font-bold" style={{ color: C.green700 }}>✓ Salvar</button>
                                        <button onClick={() => setEditandoId(null)} className="text-xs font-bold" style={{ color: C.inkSoft }}>✕ Cancelar</button>
                                      </div>
                                    </div>
                                  );
                                }
                                return (
                                  <div
                                    key={c.id}
                                    className="flex justify-between items-start"
                                    style={{
                                      paddingBottom: 8,
                                      borderBottom: idx < comprasDoFornecedor.length - 1 ? `1px solid ${C.line}` : "none",
                                    }}
                                  >
                                    <div className="flex-1" style={c.cancelada ? { opacity: 0.6 } : undefined}>
                                      <div className="font-bold text-sm flex items-center gap-2 flex-wrap">
                                        <span style={c.cancelada ? { textDecoration: "line-through" } : undefined}>{c.produto}</span>
                                        {c.cancelada && <SeloCancelado em={c.canceladaEm} />}
                                      </div>
                                      <div className="text-xs" style={{ fontFamily: monoFont, color: C.inkSoft, textDecoration: c.cancelada ? "line-through" : "none" }}>
                                        {(() => {
                                          const unidadeItem = unidadeDoProduto(c.produto, cadastros.produtos);
                                          const mostrarCx = unidadeItem !== "CX" && Number(c.quantidadeCaixas) > 0;
                                          return `${c.quantidade} ${unidadeItem}${mostrarCx ? ` (${c.quantidadeCaixas} CX)` : ""}`;
                                        })()} · {fmtMoney(c.valorFinal || c.valorTotal)}
                                      </div>
                                      {!c.cancelada && (
                                      <div className="flex gap-3 mt-1">
                                        <button
                                          onClick={() => { setEditandoId(c.id); setEditQtd(String(c.quantidade)); setEditValor(String(c.valorUnit)); }}
                                          className="text-xs font-bold"
                                          style={{ color: C.green700 }}
                                        >
                                          ✏️ Editar
                                        </button>
                                        <button
                                          onClick={() => cancelarCompra(c)}
                                          className="text-xs font-bold"
                                          style={{ color: C.rust }}
                                        >
                                          🚫 Cancelar compra
                                        </button>
                                      </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </Card>
                        );
                      })}
                    </div>
                    )}
                  </div>
                );
              })}
            </div>
            {canceladasHoje.length > 0 && (
              <details className="mt-3">
                <summary className="text-xs font-bold cursor-pointer" style={{ color: C.inkSoft }}>
                  Canceladas ({canceladasHoje.length}) — guardadas, não entram em nenhum total
                </summary>
                <div className="flex flex-col gap-2 mt-2">
                  {canceladasHoje.map((c) => (
                    <div key={c.id} className="text-xs rounded-lg p-2" style={{ background: C.cardAlt, opacity: 0.6 }}>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span style={{ textDecoration: "line-through" }}>
                          {c.clienteDestino === "ESTOQUE" ? "Estoque" : cadastros.clientes.find((cl) => cl.id === c.clienteDestino)?.nome || "—"} · {cadastros.produtores.find((p) => p.id === c.produtorId)?.nome || "—"} · {c.produto}
                        </span>
                        <SeloCancelado em={c.canceladaEm} />
                      </div>
                      <div style={{ color: C.inkSoft, fontFamily: monoFont }}>{fmtMoney(c.valorFinal || c.valorTotal)}</div>
                    </div>
                  ))}
                </div>
              </details>
            )}
            </>
          );
        })()
      )}
          </>
        )}
        {view === "requisicao" && <RequisicaoTab cadastros={cadastros} transacoes={transacoes} setRecibo={setRecibo} />}
        {view === "folha-pedido" && <FolhaDePedidoTab cadastros={cadastros} transacoes={transacoes} />}
        {view === "folha-carga" && <FolhaDeCargaTab cadastros={cadastros} transacoes={transacoes} />}
        {view === "relatorio-mensal" && <RelatorioMensalComprasTab cadastros={cadastros} transacoes={transacoes} />}
      </Card>
    </>
  );
}

// Pedido de venda para térmica: uma página por pedido, na largura do rolo (80mm).
// Cada pedido é um cliente no dia com todos os seus itens e preços.
function montarCorpoPedidoTermico(itens, cliente, dataSelecionada, cadastros) {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const subtotal = itens.reduce((s, v) => s + Number(v.valorFinal ?? v.valorTotal), 0);
  const desconto = cliente?.temDescontoFundoRural ? subtotal * 0.0163 : 0;
  const total = subtotal - desconto;
  const linhas = itens
    .map((v) => {
      const un = unidadeDoProduto(v.produto, cadastros.produtos);
      const cx = un !== "CX" && Number(v.quantidadeCaixas) > 0 ? ` (${v.quantidadeCaixas} CX)` : "";
      return `<tr><td style="padding:3px 0;font-size:12px;vertical-align:top"><b>${esc(v.produto)}</b><br/>${esc(v.quantidade)} ${esc(un)}${cx} x ${esc(fmtMoney(v.precoUnit))}</td><td style="text-align:right;font-size:12px;vertical-align:top;white-space:nowrap"><b>${esc(fmtMoney(v.valorFinal ?? v.valorTotal))}</b></td></tr>`;
    })
    .join("");
  return `<div style="font-family:Arial,sans-serif;color:#1C1B18;padding:4px;background:#fff">
    <div style="font-size:10px;letter-spacing:1px;color:#6E6650;font-weight:bold">${esc(cadastros.nomeEmpresa || "GAC CEASA Manager")}</div>
    <div style="font-size:18px;font-weight:bold;color:#1F4A30">Pedido de Venda</div>
    <div style="font-size:11px;color:#6E6650;margin-bottom:6px">Data da venda: <b>${esc(fmtDate(dataSelecionada))}</b></div>
    <div style="font-size:11px;color:#6E6650">Cliente</div>
    <div style="font-size:14px;font-weight:bold;margin-bottom:6px">${esc(cliente?.nome || "—")}</div>
    <table style="width:100%;border-collapse:collapse;border-top:1px solid #1F4A30">${linhas}</table>
    <div style="border-top:1px solid #1F4A30;margin-top:6px;padding-top:4px;font-size:12px">
      ${desconto > 0 ? `<div style="display:flex;justify-content:space-between"><span>Desconto fundo rural (1,63%)</span><span>-${esc(fmtMoney(desconto))}</span></div>` : ""}
      <div style="display:flex;justify-content:space-between;font-size:14px;font-weight:bold;color:#1F4A30"><span>Total</span><span>${esc(fmtMoney(total))}</span></div>
    </div>
  </div>`;
}

async function gerarPdfPedidosTermicos(grupos, dataSelecionada, cadastros, papel = 80, transacoes) {
  // Cada pedido é o mesmo recibo da tela (ReciboView), renderizado fora da tela e capturado
  // pelo mesmo caminho do pedido individual. Assim o tamanho sai igual ao do botão de cada vale.
  const { createRoot } = await import("react-dom/client");
  const { flushSync } = await import("react-dom");
  const { jsPDF } = await import("jspdf");
  const formato = papel === "A4" ? "A4" : String(papel);
  let pdf = null;
  for (const g of grupos) {
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:-10000px;top:0;background:#fff;";
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      flushSync(() => {
        root.render(
          <ReciboView tipo="venda" item={g.itens[0]} cadastros={cadastros} transacoes={transacoes} onFechar={() => {}} />
        );
      });
      await new Promise((r) => setTimeout(r, 250));
      const area = host.querySelector(".recibo-imprimir") || host;
      const cap = await capturarRecibo(area, formato);
      if (papel === "A4") {
        if (!pdf) pdf = new jsPDF({ unit: "mm", format: "a4" });
        else pdf.addPage("a4");
        pdf.addImage(cap.imgData, "JPEG", 8, 8, cap.larguraMm, cap.imgH);
      } else {
        const altura = cap.imgH + cap.margemTermica * 2;
        if (!pdf) pdf = new jsPDF({ unit: "mm", format: [cap.larguraPapel, altura] });
        else pdf.addPage([cap.larguraPapel, altura]);
        pdf.addImage(cap.imgData, "JPEG", cap.margemTermica, cap.margemTermica, cap.larguraMm, cap.imgH);
      }
    } finally {
      root.unmount();
      host.remove();
    }
  }
  const nome = papel === "A4" ? "A4" : `${papel}mm`;
  return new File([pdf.output("blob")], `Pedidos-${dataSelecionada}-${nome}.pdf`, { type: "application/pdf" });
}

// Barra da seleção de pedidos do dia: contador, marcar/limpar e o botão de impressão.
// O PDF é preparado enquanto a seleção muda, para a folha de compartilhar abrir direto no toque.
function BarraPedidosSelecao({ cidsDia, marcados, setMarcados, grupos, dataSelecionada, cadastros, transacoes }) {
  const PAPEIS = ["A4", 80, 58];
  const [pdfs, setPdfs] = useState({ A4: null, 80: null, 58: null });
  const chave = grupos.map((g) => `${g.cliente?.id}:${g.itens.length}`).join("|") + `|${dataSelecionada}`;

  useEffect(() => {
    let cancelado = false;
    setPdfs({ A4: null, 80: null, 58: null });
    if (grupos.length === 0) return undefined;
    const timer = setTimeout(async () => {
      for (const papel of PAPEIS) {
        try {
          const arquivo = await gerarPdfPedidosTermicos(grupos, dataSelecionada, cadastros, papel, transacoes);
          if (!cancelado) setPdfs((atual) => ({ ...atual, [papel]: arquivo }));
        } catch (e) {
          if (!cancelado) setPdfs((atual) => ({ ...atual, [papel]: "erro" }));
        }
      }
    }, 300);
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  const n = marcados.filter((id) => cidsDia.includes(id)).length;
  // Mesmos rótulos e estilo do botão de PDF das entregas do dia.
  const opcoes = [
    { papel: "A4", label: "📄 PDF folha A4" },
    { papel: 80, label: "📄 PDF 80mm" },
    { papel: 58, label: "📄 PDF 58mm" },
  ];

  return (
    <div>
      <div className="flex justify-between items-center mb-2 text-xs font-bold">
        <span style={{ color: C.inkSoft }}>🖨️ Imprimir pedidos do dia · {n} marcado(s)</span>
        <span className="flex gap-3">
          <button onClick={() => setMarcados(cidsDia)} style={{ color: C.green700 }}>Marcar todos</button>
          <button onClick={() => setMarcados([])} style={{ color: C.inkSoft }}>Limpar</button>
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {opcoes.map((o) => {
          const pdf = pdfs[o.papel];
          const pronto = n > 0 && pdf && pdf !== "erro";
          return (
            <button
              key={o.papel}
              disabled={!pronto}
              onClick={() => pronto && compartilharArquivoPdf(pdf)}
              className="px-2 py-3 rounded-xl font-bold text-xs text-white"
              style={{ background: C.green700, opacity: pronto ? 1 : 0.6 }}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function FormVenda({ avistaInicial = false, cadastros, transacoes, transacoesTodas, persistCadastros, persistTabelaCadastro, persistTransacoes, persistTabelaTransacao, persistVariasTabelasTransacao, showToast, setRecibo }) {
  const [view, setView] = useState("registrar");
  // Pedidos do dia marcados para impressão (ids dos clientes; um pedido = cliente no dia).
  const [pedidosMarcados, setPedidosMarcados] = useState([]);
  const [clienteId, setClienteId] = useState(cadastros.clientes[0]?.id || "");
  const [produto, setProduto] = useState(cadastros.produtos[0]?.nome || "");
  const [quantidade, setQuantidade] = useState("");
  const [precoUnit, setPrecoUnit] = useState("");
  const [quantidadeCaixas, setQuantidadeCaixas] = useState("");
  const [status, setStatus] = useState("Pendente");
  // Venda à vista: sem cliente cadastrado; o nome fica só na venda (para o vale e a reimpressão).
  const [avista, setAvista] = useState(!!avistaInicial);
  const [grupoEscolhido, setGrupoEscolhido] = useState(null);
  const nomeAvistaNorm = (nomeAvista || "").trim().toLowerCase();
  const gruposAvista = avista && nomeAvistaNorm
    ? Object.values(
        (transacoes?.vendas || [])
          .filter((v) => v.avista && !v.cancelada && v.data === todayISO() && (v.nomeAvulso || "").trim().toLowerCase() === nomeAvistaNorm)
          .reduce((m, v) => {
            const k = v.grupoAvista || v.id;
            if (!m[k]) m[k] = { id: k, itens: [] };
            m[k].itens.push(v);
            return m;
          }, {})
      ).map((g) => ({ ...g, total: g.itens.reduce((s, v) => s + Number(v.valorFinal || v.valorTotal || 0), 0) }))
    : [];
  const grupoAtivo = gruposAvista.some((g) => g.id === grupoEscolhido) ? grupoEscolhido : null;
  const [nomeAvista, setNomeAvista] = useState("");
  // Produtos já adicionados ao lote desta venda (cada um vira uma venda).
  const [itensLote, setItensLote] = useState([]);
  // Uma entrega (caminhão) cobre todas as vendas do mesmo lote.
  const [entregaVendaIds, setEntregaVendaIds] = useState(null);
  const entregaVendaId = entregaVendaIds?.[0] ?? null;
  const setEntregaVendaId = (id) => setEntregaVendaIds(id ? [id] : null);
  const [editandoId, setEditandoId] = useState(null);
  const [editQtd, setEditQtd] = useState("");
  const [editPreco, setEditPreco] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [mostrarMaisOpcoes, setMostrarMaisOpcoes] = useState(false);
  // Mesma lógica da Compra: sem isso, a venda de ontem "desaparecia" no dia
  // seguinte e não dava pra corrigir quantidade/preço na conferência.
  const [dataFiltro, setDataFiltro] = useState(todayISO());
  const total = (Number(quantidade) || 0) * (Number(precoUnit) || 0);
  
  // Verifica se cliente tem desconto fundo rural
  const clienteSelecionado = cadastros.clientes.find((c) => c.id === clienteId);
  const temDescontoFundoRural = clienteSelecionado?.temDescontoFundoRural;
  const desconto = temDescontoFundoRural ? total * 0.0163 : 0;
  const valorFinal = total - desconto;

  useEffect(() => {
    const p = cadastros.produtos.find((p) => p.nome === produto);
    if (p && p.precoVenda) setPrecoUnit(String(p.precoVenda));
  }, [produto]); // eslint-disable-line react-hooks/exhaustive-deps

  const addCliente = async (dados) => {
    const novo = { id: uid(), codigo: Date.now() % 100000, ...dados };
    await persistTabelaCadastro("clientes", [...cadastros.clientes, novo]);
    setClienteId(novo.id);
  };

  // Lote da venda: o cliente vale pra todos os produtos da lista. Cada produto
  // vira uma venda própria, com o próprio preço, desconto e recebimento.
  const linhaAtualVenda = { produto, quantidade, precoUnit, quantidadeCaixas };
  const linhaVendaValida = (l) =>
    !!l.produto &&
    Number(l.quantidade) > 0 &&
    Number(l.precoUnit) > 0 &&
    !avisoConversaoCaixa(l.produto, l.quantidadeCaixas, cadastros.produtos);
  const linhaVendaTocada = (l) => !!(l.quantidade || l.precoUnit || l.quantidadeCaixas);
  const atualVendaValida = linhaVendaValida(linhaAtualVenda);
  const valoresDaLinhaVenda = (l) => {
    const tot = (Number(l.quantidade) || 0) * (Number(l.precoUnit) || 0);
    const desc = temDescontoFundoRural ? tot * 0.0163 : 0;
    return { total: tot, desconto: desc, valorFinal: tot - desc };
  };
  const detalheLinhaVenda = (l) => {
    const un = unidadeDoProduto(l.produto, cadastros.produtos);
    const cx = un !== "CX" && Number(l.quantidadeCaixas) > 0 ? ` (${l.quantidadeCaixas} CX)` : "";
    return `${Number(l.quantidade)} ${un}${cx} × ${fmtMoney(l.precoUnit)}`;
  };
  const quantidadeLancar = itensLote.length + (atualVendaValida ? 1 : 0);
  // Diz o que falta na linha atual, pra não deixar o botão morto sem explicação.
  const faltaLinhaVenda = (l) => {
    if (!l.produto) return "escolha o produto";
    if (!(Number(l.quantidade) > 0)) return "informe a quantidade";
    if (!(Number(l.precoUnit) > 0)) return "informe o preço";
    return avisoConversaoCaixa(l.produto, l.quantidadeCaixas, cadastros.produtos);
  };
  const motivoVenda = linhaVendaTocada(linhaAtualVenda) && !atualVendaValida ? faltaLinhaVenda(linhaAtualVenda) : null;

  const adicionarItemVenda = () => {
    if (!atualVendaValida) {
      showToast(faltaLinhaVenda(linhaAtualVenda) || "Preencha produto, quantidade e preço");
      return;
    }
    setItensLote((lista) => [
      ...lista,
      { id: uid(), produto, quantidade: Number(quantidade), precoUnit: Number(precoUnit), quantidadeCaixas: Number(quantidadeCaixas) || 0 },
    ]);
    // Zera a linha inteira: o próximo produto começa do zero, sem resto do anterior.
    setQuantidade("");
    setQuantidadeCaixas("");
    setPrecoUnit("");
  };

  const removerItemVenda = (id) => setItensLote((lista) => lista.filter((l) => l.id !== id));

  const salvar = async () => {
    if (salvando) return; // trava contra duplo clique enquanto ainda está salvando
    if (avista ? !nomeAvista.trim() : !clienteId) {
      showToast(avista ? "Digite o nome para o vale da venda à vista" : "Escolha o cliente");
      return;
    }
    const lista = [...itensLote];
    if (atualVendaValida) {
      lista.push({ id: uid(), produto, quantidade: Number(quantidade), precoUnit: Number(precoUnit), quantidadeCaixas: Number(quantidadeCaixas) || 0 });
    } else if (linhaVendaTocada(linhaAtualVenda)) {
      showToast(`Falta ${faltaLinhaVenda(linhaAtualVenda)} (ou apague os valores do produto atual)`);
      return;
    }
    if (lista.length === 0) {
      showToast("Escolha o produto, a quantidade e o preço");
      return;
    }
    setSalvando(true);
    const statusFinal = avista ? "Pago" : status;
    const clienteFinal = avista ? null : clienteId;
    const nomeFinal = avista ? nomeAvista.trim() : null;
    const grupoNovo = avista ? (grupoAtivo || "av-" + uid()) : null;
    const novas = lista.map((l) => {
      const v = valoresDaLinhaVenda(l);
      return {
        id: uid(),
        data: todayISO(),
        clienteId: clienteFinal,
        avista: !!avista,
        nomeAvulso: nomeFinal,
        grupoAvista: grupoNovo,
        produto: l.produto,
        quantidade: l.quantidade,
        quantidadeCaixas: l.quantidadeCaixas,
        precoUnit: l.precoUnit,
        valorTotal: v.total,
        desconto: v.desconto,
        valorFinal: v.valorFinal,
        status: statusFinal,
        entrega: null,
      };
    });
    // Se a venda já nasce marcada como "Pago", lança também um recebimento
    // para cada venda do lote, igual ao que já era feito para uma venda só.
    const recebimentosAutomaticos =
      statusFinal === "Pago"
        ? novas.map((nova) => ({
            id: uid(),
            data: nova.data,
            clienteId: clienteFinal,
            valor: nova.valorFinal,
            tipo: "pagamento",
            formaPagamento: null,
            obs: `Recebimento automático — venda de ${nova.produto}`,
            vendaId: nova.id,
          }))
        : [];
    // Não deixa o botão preso em "Salvando…": se o servidor não responder em 15s, avisa e libera.
    const limite = new Promise((_, rejeita) => setTimeout(() => rejeita(new Error("tempo esgotado")), 15000));
    try {
      await Promise.race([
        persistTransacoes({
          ...transacoes,
          vendas: [...novas, ...transacoes.vendas],
          recebimentos: [...recebimentosAutomaticos, ...transacoes.recebimentos],
        }),
        limite,
      ]);
    } catch (erroSalvar) {
      setSalvando(false);
      showToast(
        erroSalvar?.message === "tempo esgotado"
          ? "O servidor demorou para confirmar. Veja se a venda aparece na lista do dia antes de lançar de novo."
          : "Não foi possível salvar a venda. Tente de novo."
      );
      return;
    }
    setItensLote([]);
    if (avista) { setNomeAvista(""); setGrupoEscolhido(null); }
    setQuantidade("");
    setQuantidadeCaixas("");
    setPrecoUnit("");
    setSalvando(false);
    showToast(
      novas.length > 1
        ? `${novas.length} vendas registradas`
        : status === "Pago"
          ? "Venda registrada e já lançada como paga em Contas"
          : "Venda registrada"
    );
    setEntregaVendaIds(novas.map((n) => n.id));
  };

  const editar = async (vendaId) => {
    if (!editQtd || !editPreco) return;
    const novaQtd = Number(editQtd);
    const novoPreco = Number(editPreco);
    const nextVendas = transacoes.vendas.map((v) =>
      v.id === vendaId 
        ? { ...v, quantidade: novaQtd, precoUnit: novoPreco, valorTotal: novaQtd * novoPreco, valorFinal: (novaQtd * novoPreco) - (v.desconto || 0) }
        : v
    );
    await persistTransacoes({ ...transacoes, vendas: nextVendas });
    setEditandoId(null);
    setEditQtd("");
    setEditPreco("");
    showToast("✅ Venda atualizada!");
  };

  // Lista completa (inclusive canceladas) — só "Minhas Vendas" mostra as canceladas.
  const vendasTodas = (transacoesTodas || transacoes).vendas || [];

  const cancelarVenda = async (venda) => {
    // Cancelar NÃO apaga a venda: ela continua aparecendo aqui em "Minhas
    // Vendas" marcada como CANCELADA, mas sai de tudo que soma/imprime:
    // Entregas, Estoque, Conta Corrente do cliente, Relatório e Dashboard.
    const unidadeVenda = unidadeDoProduto(venda.produto, cadastros.produtos);
    const aviso = venda.entrega
      ? `Essa venda já tem dados de entrega preenchidos. Confirma cancelar mesmo assim?\n\n${venda.produto} · ${venda.quantidade} ${unidadeVenda}\n\nEla continua na lista, marcada como CANCELADA.`
      : `Cancelar esta venda?\n\n${venda.produto} · ${venda.quantidade} ${unidadeVenda}\n\nEla continua na lista, marcada como CANCELADA.`;
    const confirmado = window.confirm(aviso);
    if (!confirmado) return;

    const nextVendas = vendasTodas.map((v) =>
      v.id === venda.id ? { ...v, cancelada: true, canceladaEm: new Date().toISOString() } : v
    );
    // O recebimento que o próprio app lançou sozinho quando a venda nasceu
    // como "Pago" sai junto — senão o cliente ficaria com um crédito de uma
    // venda que não existe mais. Recebimentos lançados à mão não são tocados.
    const nextRecebimentos = transacoes.recebimentos.filter((r) => r.vendaId !== venda.id);
    await persistTransacoes({ ...transacoes, vendas: nextVendas, recebimentos: nextRecebimentos });
    showToast("Venda cancelada");
  };

  if (entregaVendaId) {
    const vendaSalva = transacoes.vendas.find((v) => v.id === entregaVendaId);
    return (
      <EntregaVendaForm
        vendaId={entregaVendaId}
        vendaIds={entregaVendaIds}
        venda={vendaSalva}
        transacoes={transacoes}
        persistTransacoes={persistTransacoes}
        showToast={showToast}
        setRecibo={setRecibo}
        onDone={() => setEntregaVendaId(null)}
      />
    );
  }

  return (
    <>
      <Card>
        {view !== "registrar" && (
          <button
            onClick={() => setView("registrar")}
            className="flex items-center gap-1 text-sm font-bold mb-3"
            style={{ color: C.inkSoft }}
          >
            <ChevronRight size={16} style={{ transform: "rotate(180deg)" }} />
            Voltar ao registro
          </button>
        )}

        {view === "registrar" && (
          <>
      {view === "registrar" && (
        <button
          type="button"
          onClick={() => setView("relatorio")}
          className="w-full mb-2 px-3 py-3 rounded-xl text-sm font-bold"
          style={{ background: C.cardAlt, color: C.ink, border: `2px solid ${C.line}` }}
        >
          🧾 Relatório do dia
        </button>
      )}
      <button
        type="button"
        onClick={() => setAvista((v) => !v)}
        className="w-full mb-2 px-3 py-3 rounded-xl text-sm font-bold"
        style={{
          background: avista ? C.amber500 : C.amberSoft,
          color: avista ? "#1C1B18" : C.amber500,
          border: `2px solid ${C.amber500}`,
        }}
      >
        {avista ? "🧾 Venda à vista (sem cadastro) — toque para voltar ao cliente" : "🧾 Venda à vista (sem cadastro)"}
      </button>
      {avista ? (
        <Field label="Nome para o vale (só para entrega)">
          <TextInput value={nomeAvista} onChange={(e) => setNomeAvista(e.target.value)} placeholder="Ex.: Mercado do João" />
        </Field>
      ) : (
      <Field label="Cliente">
        <SelectBusca itens={[...cadastros.clientes].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"))} value={clienteId} onChange={(e) => setClienteId(e.target.value)} placeholder="Escolha o cliente…" />
        <QuickAddCliente onAdd={addCliente} />
      </Field>
      )}
      {clienteSelecionado && temDescontoFundoRural && (
        <div className="mb-3 p-2 rounded-lg" style={{ background: "#FFEBEE" }}>
          <div className="text-xs font-bold" style={{ color: "#C62828" }}>
            📋 Cliente com Desconto Fundo Rural (1.63%)
          </div>
        </div>
      )}
      <Field label="Produto">
        <Select value={produto} onChange={(e) => setProduto(e.target.value)}>
          {[...cadastros.produtos].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR")).map((p) => (
            <option key={p.id} value={p.nome}>
              {p.nome}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Quantidade">
          <TextInput
            type="number"
            inputMode="decimal"
            min="0"
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
            placeholder="0"
          />
        </Field>
        <Field label="Preço Unit. (R$)">
          <TextInput
            type="number"
            inputMode="decimal"
            min="0"
            value={precoUnit}
            onChange={(e) => setPrecoUnit(e.target.value)}
            placeholder="0,00"
          />
        </Field>
      </div>
      {unidadeDoProduto(produto, cadastros.produtos) !== "CX" && (
        <Field label={`Quantas Caixas deram esses ${quantidade || "0"} ${unidadeDoProduto(produto, cadastros.produtos) === "KG" ? "quilos" : "unidades"}?`}>
          <TextInput
            type="number"
            inputMode="decimal"
            min="0"
            value={quantidadeCaixas}
            onChange={(e) => setQuantidadeCaixas(e.target.value)}
            placeholder="Ex: 10"
          />
          <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
            O valor da venda continua sendo calculado pelos {unidadeDoProduto(produto, cadastros.produtos) === "KG" ? "quilos" : "unidades"} reais acima — isso aqui é só pra contar certo nas caixas de carga.
          </div>
        </Field>
      )}
      <button
        onClick={adicionarItemVenda}
        className="w-full mb-3 py-2 rounded-lg text-xs font-bold"
        style={{ border: `1.5px dashed ${C.blue600}`, color: C.blue600, opacity: atualVendaValida ? 1 : 0.55 }}
      >
        ＋ Adicionar outro produto para este cliente ({itensLote.length} na lista)
      </button>
      <ItensPendentes
        cabecalho={`Lista desta venda · ${clienteSelecionado?.nome || "sem cliente"}`}
        itens={itensLote.map((l) => ({
          id: l.id,
          titulo: l.produto,
          detalhe: detalheLinhaVenda(l),
          valor: fmtMoney(valoresDaLinhaVenda(l).valorFinal),
        }))}
        onRemover={removerItemVenda}
        totalTexto={itensLote.length ? `Total da lista: ${fmtMoney(itensLote.reduce((soma, l) => soma + valoresDaLinhaVenda(l).valorFinal, 0))}` : ""}
      />
      <div style={{ backgroundColor: C.cardAlt, padding: "12px", borderRadius: "8px", marginBottom: "16px" }}>
        <div className="text-sm font-bold mb-2" style={{ color: C.ink }}>
          Subtotal: <span style={{ fontFamily: monoFont }}>{fmtMoney(total)}</span>
        </div>
        {desconto > 0 && (
          <div className="text-sm mb-2" style={{ color: C.amber500 }}>
            Desconto (-1.63%): <span style={{ fontFamily: monoFont }}>{fmtMoney(desconto)}</span>
          </div>
        )}
        <div className="text-sm font-bold" style={{ color: C.blue600 }}>
          Total: <span style={{ fontFamily: monoFont }}>{fmtMoney(valorFinal)}</span>
        </div>
      </div>

{!avista && (
      <>
      <button
        onClick={() => setMostrarMaisOpcoes((v) => !v)}
        className="w-full flex items-center justify-between px-1 py-2 mb-2"
      >
        <span className="text-xs font-bold uppercase tracking-wide" style={{ color: C.inkSoft }}>
          Mais opções (status do pagamento)
        </span>
        <ChevronRight
          size={16}
          style={{ color: C.inkSoft, transform: mostrarMaisOpcoes ? "rotate(90deg)" : "none", transition: "transform 0.15s" }}
        />
      </button>
      {mostrarMaisOpcoes && (
        <Field label="Status do pagamento">
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="Pendente">Pendente</option>
            <option value="Pago">Pago</option>
          </Select>
        </Field>
      )}
      </>
)}

      {avista && gruposAvista.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold" style={{ color: C.inkSoft }}>Já existe vale de hoje com esse nome. Onde lançar?</p>
          {gruposAvista.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setGrupoEscolhido(g.id)}
              className="text-left px-3 py-2 rounded-lg text-sm font-bold"
              style={{ background: grupoAtivo === g.id ? C.amber500 : C.cardAlt, color: grupoAtivo === g.id ? "#1C1B18" : C.ink, border: `1px solid ${C.line}` }}
            >
              Adicionar ao vale · {g.itens.length} venda(s) · R$ {g.total.toFixed(2)}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setGrupoEscolhido(null)}
            className="text-left px-3 py-2 rounded-lg text-sm font-bold"
            style={{ background: grupoAtivo === null ? C.amber500 : C.cardAlt, color: grupoAtivo === null ? "#1C1B18" : C.ink, border: `1px solid ${C.line}` }}
          >
            Novo vale separado
          </button>
        </div>
      )}
      {avista && !nomeAvista.trim() && (
        <p className="text-xs font-bold text-center" style={{ color: C.amber500 }}>
          Digite o nome para o vale para liberar o botão de registrar.
        </p>
      )}
      <PrimaryButton
        onClick={salvar}
        icon={ArrowUpCircle}
        tone="blue"
        disabled={salvando || (avista ? !nomeAvista.trim() : !clienteId)}
      >
        {salvando ? "Salvando…" : quantidadeLancar > 1 ? `Registrar ${quantidadeLancar} vendas` : "Registrar Venda"}
      </PrimaryButton>
      {motivoVenda && (
        <div className="text-xs mt-2 font-bold" style={{ color: C.rust }}>Falta: {motivoVenda}</div>
      )}

      <SectionTitle icon={ShoppingBasket} style={{ marginTop: 20 }}>Minhas Vendas</SectionTitle>

      <Field label="Ver / editar vendas deste dia">
        <TextInput
          type="date"
          value={dataFiltro}
          onChange={(e) => setDataFiltro(e.target.value)}
          max={todayISO()}
        />
        <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
          {dataFiltro === todayISO()
            ? "Mostrando hoje. Troque a data pra ver e corrigir vendas de dias anteriores (ex: na conferência de segunda-feira)."
            : `Mostrando ${fmtDate(dataFiltro)}.`}
        </div>
      </Field>

      {(() => {
        const doDia = vendasTodas.filter((v) => v.data === dataFiltro);
        if (doDia.length === 0) {
          return (
            <Card>
              <p className="text-sm" style={{ color: C.inkSoft }}>
                {dataFiltro === todayISO() ? "Nenhuma venda registrada hoje." : `Nenhuma venda registrada em ${fmtDate(dataFiltro)}.`}
              </p>
            </Card>
          );
        }
        const ativasDia = doDia.filter((v) => !v.cancelada);
        const canceladasDia = doDia.filter((v) => v.cancelada);
        // Chave do cartão: cliente no dia; venda à vista é um cartão por venda.
        const chaveDia = (v) => (v.avista ? "av:" + (v.grupoAvista || v.id) : v.clienteId);
        const clientesDia = [...new Set(ativasDia.map(chaveDia))];

        const renderItem = (v) => {
          if (editandoId === v.id) {
            return (
              <Card key={v.id} style={{ background: C.amberSoft }}>
                <div className="mb-3 font-bold">Editando Venda</div>
                <Field label="Quantidade">
                  <TextInput type="number" value={editQtd} onChange={(e) => setEditQtd(e.target.value)} placeholder={v.quantidade} />
                </Field>
                <Field label="Preço Unit (R$)">
                  <TextInput type="number" value={editPreco} onChange={(e) => setEditPreco(e.target.value)} placeholder={v.precoUnit} />
                </Field>
                <div className="flex gap-2">
                  <button onClick={() => editar(v.id)} className="text-xs font-bold" style={{ color: C.green700 }}>✓ Salvar</button>
                  <button onClick={() => setEditandoId(null)} className="text-xs font-bold" style={{ color: C.inkSoft }}>✕ Cancelar</button>
                </div>
              </Card>
            );
          }
          const unidadeV = unidadeDoProduto(v.produto, cadastros.produtos);
          const mostrarCxV = unidadeV !== "CX" && Number(v.quantidadeCaixas) > 0;
          return (
            <div key={v.id} className="flex justify-between gap-2 pt-2" style={{ borderTop: `1px solid ${C.line}` }}>
              <div className="flex-1">
                <div className="text-sm font-bold">{v.produto}</div>
                <div className="text-xs" style={{ color: C.inkSoft }}>
                  {v.quantidade} {unidadeV}{mostrarCxV ? ` (${v.quantidadeCaixas} CX)` : ""} · {v.status}
                </div>
                <div className="flex gap-3 mt-1">
                  <button onClick={() => { setEditandoId(v.id); setEditQtd(String(v.quantidade)); setEditPreco(String(v.precoUnit)); }} className="text-xs font-bold" style={{ color: C.green700 }}>✏️ Editar</button>
                  <button onClick={() => cancelarVenda(v)} className="text-xs font-bold" style={{ color: C.rust }}>🚫 Cancelar</button>
                </div>
              </div>
              <div className="font-bold text-sm" style={{ fontFamily: monoFont }}>{fmtMoney(v.valorFinal ?? v.valorTotal)}</div>
            </div>
          );
        };

        return (
          <>
            <div className="flex flex-col gap-2">
              {clientesDia.map((cid) => {
                const itens = ativasDia.filter((v) => chaveDia(v) === cid);
                const cliente = itens[0]?.avista ? { nome: itens[0].nomeAvulso } : cadastros.clientes.find((c) => c.id === cid);
                const totalCliente = itens.reduce((soma, v) => soma + Number(v.valorFinal ?? v.valorTotal), 0);
                return (
                  <Card key={cid} style={{ background: C.cardAlt }}>
                    <div className="flex justify-between items-center mb-2">
                      <button
                        onClick={() =>
                          setPedidosMarcados((p) => (p.includes(cid) ? p.filter((x) => x !== cid) : [...p, cid]))
                        }
                        className="text-lg mr-2"
                        aria-label="Selecionar pedido"
                        style={{ color: C.green700 }}
                      >
                        {pedidosMarcados.includes(cid) ? "☑" : "☐"}
                      </button>
                      <div className="font-bold text-sm flex-1">
                        {cliente?.nome || "—"}{itens[0]?.avista ? " · à vista" : ""}{" "}
                        <span className="text-xs font-normal" style={{ color: C.inkSoft }}>
                          · {itens.length} {itens.length === 1 ? "produto" : "produtos"}
                        </span>
                      </div>
                      <div className="font-bold text-sm" style={{ fontFamily: monoFont }}>{fmtMoney(totalCliente)}</div>
                    </div>
                    {setRecibo && (
                      <button
                        onClick={() => setRecibo({ tipo: "venda", item: itens[0], quemVe: "vendedor" })}
                        className="text-xs font-bold mb-2"
                        style={{ color: C.amber500 }}
                      >
                        🖨️ Imprimir pedido do cliente (todos os itens)
                      </button>
                    )}
                    <div className="flex flex-col gap-2">
                      {itens.map((v) => renderItem(v))}
                    </div>
                  </Card>
                );
              })}
            </div>
            <div className="mt-3 p-3 rounded-xl" style={{ background: C.card, border: `1px solid ${C.line}` }}>
              <BarraPedidosSelecao
              cidsDia={clientesDia}
              marcados={pedidosMarcados}
              setMarcados={setPedidosMarcados}
              grupos={clientesDia
                .filter((cid) => pedidosMarcados.includes(cid))
                .map((cid) => ({
                  cliente: ativasDia.find((v) => chaveDia(v) === cid)?.avista
                    ? { nome: ativasDia.find((v) => chaveDia(v) === cid).nomeAvulso }
                    : cadastros.clientes.find((c) => c.id === cid),
                  itens: ativasDia.filter((v) => chaveDia(v) === cid),
                }))}
              dataSelecionada={dataFiltro}
              cadastros={cadastros}
              transacoes={transacoes}
            />
            </div>
            {canceladasDia.length > 0 && (
              <details className="mt-3">
                <summary className="text-xs font-bold cursor-pointer" style={{ color: C.inkSoft }}>
                  Canceladas ({canceladasDia.length}) — guardadas, não entram em nenhum total
                </summary>
                <div className="flex flex-col gap-2 mt-2">
                  {canceladasDia.map((v) => (
                    <div key={v.id} className="text-xs rounded-lg p-2" style={{ background: C.cardAlt, opacity: 0.6 }}>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span style={{ textDecoration: "line-through" }}>
                          {cadastros.clientes.find((c) => c.id === v.clienteId)?.nome || "—"} · {v.produto}
                        </span>
                        <SeloCancelado em={v.canceladaEm} />
                      </div>
                      <div style={{ color: C.inkSoft, fontFamily: monoFont }}>{fmtMoney(v.valorFinal ?? v.valorTotal)}</div>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </>
        );
      })()}
      {transacoes.vendas.filter((v) => v.data === dataFiltro).length > 0 && (
        <>
        <MenuGerarPdfEntregasDia
          vendasDoDia={transacoes.vendas.filter((v) => v.data === dataFiltro)}
          dataSelecionada={dataFiltro}
          cadastros={cadastros}
          chave={`entrega|${dataFiltro}|${transacoes.vendas.filter((v) => v.data === dataFiltro).length}`}
        />
        <button
          onClick={() => gerarPDFRecibosEntrega(transacoes.vendas.filter((v) => v.data === dataFiltro), dataFiltro, cadastros)}
          className="w-full mt-3 px-4 py-3 rounded-xl font-bold text-sm text-white"
          style={{ background: C.green700 }}
        >
          🖨️ Imprimir Entregas do Dia
        </button>
        </>
      )}
          </>
        )}
        {view === "relatorio" && (
          <RelatorioVendasTab
            cadastros={cadastros}
            transacoes={transacoes}
            persistTabelaTransacao={persistTabelaTransacao}
            persistVariasTabelasTransacao={persistVariasTabelasTransacao}
            persistTabelaCadastro={persistTabelaCadastro}
            showToast={showToast}
          />
        )}
      </Card>
    </>
  );
}

function EntregaVendaForm({ vendaId, vendaIds, initial, venda, transacoes, persistTransacoes, showToast, setRecibo, onDone }) {
  const [placa, setPlaca] = useState(initial?.placa || "");
  const [localEntrega, setLocalEntrega] = useState(initial?.localEntrega || "");
  const [carregador, setCarregador] = useState(initial?.carregador || "");
  const [caixasEmprestadas, setCaixasEmprestadas] = useState(initial?.caixasEmprestadas || false);
  const [obsCaixas, setObsCaixas] = useState(initial?.obsCaixas || "");

  const salvarEntrega = async () => {
    const idsDaEntrega = vendaIds || [vendaId];
    const nextVendas = transacoes.vendas.map((v) =>
      idsDaEntrega.includes(v.id)
        ? {
            ...v,
            entrega: {
              placa: placa.trim(),
              localEntrega: localEntrega.trim(),
              carregador: carregador.trim(),
              caixasEmprestadas,
              obsCaixas: obsCaixas.trim(),
              confirmada: initial?.confirmada || false,
            },
          }
        : v
    );
    await persistTransacoes({ ...transacoes, vendas: nextVendas });
    showToast("Dados de entrega salvos");
    onDone();
  };

  return (
    <Card>
      <div className="flex items-center gap-2 mb-3">
        <Truck size={18} style={{ color: C.green700 }} />
        <div
          className="text-sm font-bold uppercase tracking-wide"
          style={{ color: C.ink, fontFamily: displayFont, fontWeight: 800 }}
        >
          Dados de Entrega
        </div>
      </div>
      <p className="text-xs mb-3" style={{ color: C.inkSoft }}>
        {initial
          ? "Atualize os dados do transporte dessa venda."
          : 'Venda registrada. Preencha os dados do transporte agora, ou pule e preencha depois em "Entregas".'}
      </p>
      <Field label="Placa do Caminhão">
        <TextInput
          placeholder="Ex: ABC-1D23"
          value={placa}
          onChange={(e) => setPlaca(e.target.value.toUpperCase())}
          autoFocus
        />
      </Field>
      <Field label="Local de Entrega">
        <TextInput
          placeholder="Ex: Galpão 4, Box 12"
          value={localEntrega}
          onChange={(e) => setLocalEntrega(e.target.value)}
        />
      </Field>
      <Field label="Nome do Carregador">
        <TextInput
          placeholder="Ex: Marcos"
          value={carregador}
          onChange={(e) => setCarregador(e.target.value)}
        />
      </Field>
      <Field label="Caixas Emprestadas?">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setCaixasEmprestadas(true)}
            className="flex-1 py-2.5 rounded-xl font-bold text-sm"
            style={{
              background: caixasEmprestadas ? C.amber500 : C.cardAlt,
              color: caixasEmprestadas ? C.green900 : C.ink,
              border: `1px solid ${caixasEmprestadas ? C.amber500 : C.line}`,
            }}
          >
            Sim
          </button>
          <button
            type="button"
            onClick={() => setCaixasEmprestadas(false)}
            className="flex-1 py-2.5 rounded-xl font-bold text-sm"
            style={{
              background: !caixasEmprestadas ? C.green700 : C.cardAlt,
              color: !caixasEmprestadas ? "#fff" : C.ink,
              border: `1px solid ${!caixasEmprestadas ? C.green700 : C.line}`,
            }}
          >
            Não
          </button>
        </div>
      </Field>
      {caixasEmprestadas && (
        <Field label="Observação sobre as caixas">
          <TextInput
            placeholder="Ex: 20 caixas verdes, devolver até sexta"
            value={obsCaixas}
            onChange={(e) => setObsCaixas(e.target.value)}
          />
        </Field>
      )}
      <div className="flex gap-2">
        <PrimaryButton onClick={salvarEntrega} icon={Truck} tone="blue">
          Salvar Entrega
        </PrimaryButton>
      </div>
      {venda && setRecibo && (
        <button
          onClick={() => setRecibo({ tipo: "venda", item: venda })}
          className="w-full text-center text-xs font-bold mt-3"
          style={{ color: C.amber500 }}
        >
          Imprimir pedido desta venda
        </button>
      )}
      <button
        onClick={onDone}
        className="w-full text-center text-xs font-bold mt-3"
        style={{ color: C.inkSoft }}
      >
        {initial ? "Cancelar" : "Pular por agora"}
      </button>
    </Card>
  );
}

function FormRecebimento({ cadastros, transacoes, persistTransacoes, showToast }) {
  const [clienteId, setClienteId] = useState(cadastros.clientes[0]?.id || "");
  const [data, setData] = useState(todayISO());
  const [tipo, setTipo] = useState("pagamento"); // "pagamento" | "ajuste"
  const [formaPagamento, setFormaPagamento] = useState("PIX");
  const [valor, setValor] = useState("");
  const [obs, setObs] = useState("");
  const [salvando, setSalvando] = useState(false);

  const salvar = async () => {
    if (salvando) return; // trava contra duplo clique enquanto ainda está salvando
    if (!clienteId || !valor) return;
    // Mesma trava de confirmação do pagamento ao produtor: evita lançar no cliente errado
    const cli = cadastros.clientes.find((c) => c.id === clienteId);
    const valorNum = Number(valor);
    const debitoCli = transacoes.vendas
      .filter((v) => v.clienteId === clienteId)
      .reduce((s, v) => s + Number(v.valorFinal ?? v.valorTotal), 0);
    const creditoCli = pagamentosValidos(transacoes.recebimentos)
      .filter((r) => r.clienteId === clienteId)
      .reduce((s, r) => s + Number(r.valor), 0);
    const saldoAntesCli = debitoCli - creditoCli;
    const resumo = [
      `${tipo === "pagamento" ? "Recebimento" : "Desconto/Ajuste"} de ${fmtMoney(valorNum)}`,
      `Cliente: ${cli?.nome || "—"}`,
      tipo === "pagamento" ? `Forma: ${formaPagamento}` : null,
      `Data: ${fmtDate(data)}`,
      `Saldo do cliente: ${fmtMoney(saldoAntesCli)} → ${fmtMoney(saldoAntesCli - valorNum)}`,
    ]
      .filter(Boolean)
      .join("\n");
    if (!window.confirm("Confira antes de salvar:\n\n" + resumo)) return;
    setSalvando(true);
    const novo = {
      id: uid(),
      data,
      clienteId,
      valor: Number(valor),
      tipo,
      formaPagamento: tipo === "pagamento" ? formaPagamento : null,
      obs,
    };
    await persistTransacoes({
      ...transacoes,
      recebimentos: [novo, ...transacoes.recebimentos],
    });
    setValor("");
    setObs("");
    setSalvando(false);
    showToast(tipo === "pagamento" ? "Recebimento registrado" : "Desconto/Ajuste registrado");
  };

  return (
    <Card>
      <Field label="Cliente">
        <SelectBusca itens={[...cadastros.clientes].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"))} value={clienteId} onChange={(e) => setClienteId(e.target.value)} placeholder="Escolha o cliente…" />
      </Field>
      <Field label="Data">
        <TextInput type="date" value={data} onChange={(e) => setData(e.target.value)} max={todayISO()} />
      </Field>
      <Field label="Tipo de Lançamento">
        <Select value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="pagamento">Recebimento (dinheiro entrou de verdade)</option>
          <option value="ajuste">Desconto / Ajuste (abate a dívida, sem receber)</option>
        </Select>
      </Field>
      {tipo === "pagamento" && (
        <Field label="Forma de Pagamento">
          <Select value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value)}>
            <option value="PIX">PIX</option>
            <option value="DINHEIRO">Dinheiro</option>
            <option value="BOLETO">Boleto</option>
            <option value="CHEQUE">Cheque</option>
          </Select>
        </Field>
      )}
      <Field label={tipo === "pagamento" ? "Valor Recebido (R$)" : "Valor do Desconto (R$)"}>
        <TextInput
          type="number"
          inputMode="decimal"
          min="0"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          placeholder="0,00"
        />
      </Field>
      <Field label="Observação (opcional)">
        <TextInput
          value={obs}
          onChange={(e) => setObs(e.target.value)}
          placeholder={tipo === "pagamento" ? "Ex: referente a boleto nº..." : "Ex: motivo do desconto"}
        />
      </Field>
      <PrimaryButton
        onClick={salvar}
        icon={HandCoins}
        tone="blue"
        disabled={salvando || !clienteId || !valor || Number(valor) <= 0}
      >
        {salvando ? "Salvando…" : tipo === "pagamento" ? "Registrar Recebimento" : "Registrar Desconto/Ajuste"}
      </PrimaryButton>
    </Card>
  );
}

function FormPagamento({ cadastros, transacoes, persistTransacoes, showToast }) {
  const [produtorId, setProdutorId] = useState(cadastros.produtores[0]?.id || "");
  const [data, setData] = useState(todayISO());
  const [tipo, setTipo] = useState("pagamento"); // "pagamento" | "ajuste"
  const [formaPagamento, setFormaPagamento] = useState("PIX");
  const [valor, setValor] = useState("");
  const [obs, setObs] = useState("");
  const [salvando, setSalvando] = useState(false);

  const salvar = async () => {
    if (salvando) return; // trava contra duplo clique enquanto ainda está salvando
    if (!produtorId || !valor) return;
    // Confirmação antes de gravar: mostra para quem vai o dinheiro e como fica o saldo
    const pr = cadastros.produtores.find((x) => x.id === produtorId);
    const valorNum = Number(valor);
    const saldoAntes = saldoDoProdutor(transacoes, produtorId);
    const resumo = [
      `${tipo === "pagamento" ? "Pagamento" : "Desconto/Ajuste"} de ${fmtMoney(valorNum)}`,
      `Produtor: ${pr?.nome || "—"}${pr?.codigo ? ` (código ${pr.codigo})` : ""}`,
      pr?.chavePix ? `Pix: ${pr.chavePix}` : null,
      pr?.telefone ? `Telefone: ${pr.telefone}` : null,
      `Data: ${fmtDate(data)}`,
      `Saldo do produtor: ${fmtMoney(saldoAntes)} → ${fmtMoney(saldoAntes - valorNum)}`,
    ]
      .filter(Boolean)
      .join("\n");
    if (!window.confirm("Confira antes de salvar:\n\n" + resumo)) return;
    setSalvando(true);
    const novo = {
      id: uid(),
      data,
      produtorId,
      valor: Number(valor),
      tipo,
      formaPagamento: tipo === "pagamento" ? formaPagamento : null,
      obs,
    };
    await persistTransacoes({
      ...transacoes,
      pagamentos: [novo, ...transacoes.pagamentos],
    });
    setValor("");
    setObs("");
    setSalvando(false);
    showToast(tipo === "pagamento" ? "Pagamento registrado" : "Desconto/Ajuste registrado");
  };

  return (
    <Card>
      <Field label="Produtor">
        <SelectBusca itens={[...cadastros.produtores].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"))} value={produtorId} onChange={(e) => setProdutorId(e.target.value)} placeholder="Escolha o produtor…" />
      </Field>
      <Field label="Data">
        <TextInput type="date" value={data} onChange={(e) => setData(e.target.value)} max={todayISO()} />
      </Field>
      <Field label="Tipo de Lançamento">
        <Select value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="pagamento">Pagamento (dinheiro saiu de verdade)</option>
          <option value="ajuste">Desconto / Ajuste (abate a dívida, sem pagar)</option>
        </Select>
      </Field>
      {tipo === "pagamento" && (
        <Field label="Forma de Pagamento">
          <Select value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value)}>
            <option value="PIX">PIX</option>
            <option value="DINHEIRO">Dinheiro</option>
            <option value="BOLETO">Boleto</option>
            <option value="CHEQUE">Cheque</option>
          </Select>
        </Field>
      )}
      <Field label={tipo === "pagamento" ? "Valor Pago (R$)" : "Valor do Desconto (R$)"}>
        <TextInput
          type="number"
          inputMode="decimal"
          min="0"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          placeholder="0,00"
        />
      </Field>
      <Field label="Observação (opcional)">
        <TextInput
          value={obs}
          onChange={(e) => setObs(e.target.value)}
          placeholder={tipo === "pagamento" ? "Ex: referente a nota nº..." : "Ex: mercadoria com problema"}
        />
      </Field>
      <PrimaryButton
        onClick={salvar}
        icon={Landmark}
        tone="green"
        disabled={salvando || !produtorId || !valor || Number(valor) <= 0}
      >
        {salvando ? "Salvando…" : tipo === "pagamento" ? "Registrar Pagamento" : "Registrar Desconto/Ajuste"}
      </PrimaryButton>
    </Card>
  );
}

/* ---------------------------------------------------------------------- */
/* Entregas Tab (pós-venda)                                               */
/* ---------------------------------------------------------------------- */
function EntregasTab({ cadastros, transacoes, persistTransacoes, showToast, soMeuNome, setRecibo }) {
  const clienteNome = (id) => cadastros.clientes.find((c) => c.id === id)?.nome || "—";
  // Venda à vista não tem cadastro: o nome é o que foi digitado na hora
  const nomeDaVenda = (v) => (v.avista ? v.nomeAvulso || "—" : clienteNome(v.clienteId));
  const [editandoId, setEditandoId] = useState(null);
  const [entreguesAberto, setEntreguesAberto] = useState(false); // cascata: fechada por padrão

  const norm = (s) => (s || "").trim().toLowerCase();
  const ehMinha = (v) => !soMeuNome || norm(v.entrega?.carregador) === norm(soMeuNome);

  const comEntrega = transacoes.vendas.filter((v) => v.entrega && ehMinha(v));
  const pendentes = comEntrega.filter((v) => !v.entrega.confirmada);
  // "Entregues" mostra tudo que já foi confirmado, mais recente primeiro —
  // fica escondido atrás de um "cascata" fechado por padrão, então nada
  // "some": só fica agrupado numa seção que você abre quando quiser conferir.
  const confirmadas = comEntrega
    .filter((v) => v.entrega.confirmada)
    .sort((a, b) => (b.entrega.dataConfirmacao || b.data || "").localeCompare(a.entrega.dataConfirmacao || a.data || ""));
  // vendas sem dados de entrega só fazem sentido pra quem cadastra (gestor);
  // o entregador só vê o que já está com o nome dele
  const semDados = soMeuNome ? [] : transacoes.vendas.filter((v) => !v.entrega);

  const toggleConfirmada = async (vendaId, next) => {
    const nextVendas = transacoes.vendas.map((v) =>
      v.id === vendaId
        ? {
            ...v,
            entrega: {
              ...v.entrega,
              confirmada: next,
              dataConfirmacao: next ? todayISO() : null,
            },
          }
        : v
    );
    await persistTransacoes({ ...transacoes, vendas: nextVendas });
    showToast(next ? "Entrega confirmada" : "Entrega desmarcada");
  };

  const EntregaCard = ({ v }) => {
    if (editandoId === v.id) {
      return (
        <EntregaVendaForm
          vendaId={v.id}
          initial={v.entrega}
          transacoes={transacoes}
          persistTransacoes={persistTransacoes}
          showToast={showToast}
          onDone={() => setEditandoId(null)}
        />
      );
    }
    return (
      <Card key={v.id} className="flex items-start justify-between gap-3">
        <div className="flex-1">
          <div className="font-bold text-sm">{nomeDaVenda(v)}</div>
          <div className="text-xs" style={{ color: C.inkSoft }}>
            {v.produto} · {(() => {
              const unidadeV = unidadeDoProduto(v.produto, cadastros.produtos);
              const mostrarCxV = unidadeV !== "CX" && Number(v.quantidadeCaixas) > 0;
              return `${v.quantidade} ${unidadeV}${mostrarCxV ? ` (${v.quantidadeCaixas} CX)` : ""}`;
            })()} · {fmtDate(v.data)}
          </div>
          <div className="text-xs mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5" style={{ color: C.inkSoft }}>
            <span>
              <b style={{ color: C.ink }}>Placa:</b> {v.entrega.placa || "—"}
            </span>
            <span>
              <b style={{ color: C.ink }}>Local:</b> {v.entrega.localEntrega || "—"}
            </span>
            <span>
              <b style={{ color: C.ink }}>Carregador:</b> {v.entrega.carregador || "—"}
            </span>
            <span>
              <b style={{ color: C.ink }}>Caixas Emprestadas:</b> {v.entrega.caixasEmprestadas ? "Sim" : "Não"}
            </span>
          </div>
          {v.entrega.caixasEmprestadas && v.entrega.obsCaixas && (
            <div className="text-xs mt-1" style={{ color: C.amber500 }}>
              📦 {v.entrega.obsCaixas}
            </div>
          )}
          <button
            onClick={() => setEditandoId(v.id)}
            className="text-xs font-bold mt-1.5"
            style={{ color: C.green700 }}
          >
            Editar dados
          </button>
          {setRecibo && (
            <>
              {ehPrimeiraVendaDoPedido(v, transacoes.vendas) && (
              <button
                onClick={() => setRecibo({ tipo: "venda", item: v })}
                className="text-xs font-bold mt-1.5 ml-3"
                style={{ color: C.amber500 }}
              >
                Imprimir pedido
              </button>
              )}
              <button
                onClick={() => setRecibo({ tipo: "entrega", item: v })}
                className="text-xs font-bold mt-1.5 ml-3"
                style={{ color: C.green700 }}
              >
                Imprimir entrega
              </button>
            </>
          )}
        </div>
        <button
          onClick={() => toggleConfirmada(v.id, !v.entrega.confirmada)}
          className="flex flex-col items-center gap-1 flex-shrink-0"
        >
          <span
            className="flex items-center justify-center rounded-md"
            style={{
              width: 30,
              height: 30,
              background: v.entrega.confirmada ? C.green700 : C.cardAlt,
              border: `2px solid ${v.entrega.confirmada ? C.green700 : C.line}`,
            }}
          >
            {v.entrega.confirmada && <Check size={18} color="#fff" />}
          </span>
          <span className="text-xs font-bold" style={{ color: C.inkSoft }}>
            Entregue
          </span>
        </button>
      </Card>
    );
  };

  return (
    <div>
      {pendentes.length > 0 && (
        <>
          <SectionTitle icon={Truck}>Entregas pendentes</SectionTitle>
          <div className="flex flex-col gap-2">
            {pendentes.map((v) => (
              <EntregaCard key={v.id} v={v} />
            ))}
          </div>
        </>
      )}

      {semDados.length > 0 && (
        <>
          <SectionTitle icon={AlertTriangle}>Vendas sem dados de entrega</SectionTitle>
          <div className="flex flex-col gap-2">
            {semDados.map((v) =>
              editandoId === v.id ? (
                <EntregaVendaForm
                  key={v.id}
                  vendaId={v.id}
                  transacoes={transacoes}
                  persistTransacoes={persistTransacoes}
                  showToast={showToast}
                  onDone={() => setEditandoId(null)}
                />
              ) : (
                <Card key={v.id} className="flex items-center justify-between">
                  <div>
                    <div className="font-bold text-sm">{nomeDaVenda(v)}</div>
                    <div className="text-xs" style={{ color: C.inkSoft }}>
                      {v.produto} · {(() => {
                        const unidadeV = unidadeDoProduto(v.produto, cadastros.produtos);
                        const mostrarCxV = unidadeV !== "CX" && Number(v.quantidadeCaixas) > 0;
                        return `${v.quantidade} ${unidadeV}${mostrarCxV ? ` (${v.quantidadeCaixas} CX)` : ""}`;
                      })()} · {fmtDate(v.data)}
                    </div>
                  </div>
                  <button
                    onClick={() => setEditandoId(v.id)}
                    className="px-3 py-2 rounded-lg font-bold text-xs flex items-center gap-1.5 flex-shrink-0"
                    style={{ background: C.amber500, color: C.green900 }}
                  >
                    <Truck size={14} />
                    Adicionar
                  </button>
                </Card>
              )
            )}
          </div>
        </>
      )}

      {comEntrega.length > 0 && (
        <>
          <button
            onClick={() => setEntreguesAberto(!entreguesAberto)}
            className="w-full flex items-center justify-between px-1 py-2 mb-2"
          >
            <div className="flex items-center gap-2">
              <Check size={16} style={{ color: C.green700 }} />
              <span className="font-bold text-sm" style={{ fontFamily: displayFont, color: C.green700 }}>
                Entregues ({confirmadas.length})
              </span>
            </div>
            <ChevronRight
              size={18}
              style={{
                color: C.inkSoft,
                transform: entreguesAberto ? "rotate(90deg)" : "rotate(0deg)",
                transition: "transform 0.15s",
              }}
            />
          </button>
          {entreguesAberto && (
            <div className="flex flex-col gap-2 mb-2">
              {confirmadas.length === 0 ? (
                <Card>
                  <p className="text-sm" style={{ color: C.inkSoft }}>
                    Nenhuma entrega confirmada ainda.
                  </p>
                </Card>
              ) : (
                confirmadas.map((v) => <EntregaCard key={v.id} v={v} />)
              )}
            </div>
          )}
        </>
      )}

      {comEntrega.length === 0 && semDados.length === 0 && (
        <Card>
          <p className="text-sm" style={{ color: C.inkSoft }}>
            {soMeuNome
              ? "Nenhuma entrega atribuída ao seu nome ainda."
              : "Nenhuma venda registrada ainda."}
          </p>
        </Card>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Meus Pedidos — tela do Distribuidor: só visualização das compras       */
/* destinadas a ele, com opção de pedir aumento de quantidade.            */
/* ---------------------------------------------------------------------- */
function MeusPedidosDistribuidorTab({ cadastros, transacoes, persistTabelaTransacao, showToast, soMeuNome }) {
  const norm = (s) => (s || "").trim().toLowerCase();
  const meuRegistro = normalizarEquipe(cadastros.compradoresVendedores).find(
    (e) => e.funcao === "distribuidor" && norm(e.nome) === norm(soMeuNome)
  );
  const minhasEmpresas = meuRegistro?.clientesIds || [];

  const [dataSelecionada, setDataSelecionada] = useState(todayISO());
  const [mostrarForm, setMostrarForm] = useState(false);
  const [produtoPedido, setProdutoPedido] = useState(cadastros.produtos[0]?.nome || "");
  const [qtdPedido, setQtdPedido] = useState("");
  const [obsPedido, setObsPedido] = useState("");
  const [enviando, setEnviando] = useState(false);

  // "Fazer Pedido" — o distribuidor lança AQUI o que ele quer comprado, antes
  // da compra acontecer, em vez de mandar por papel/WhatsApp. Fica separado
  // do "Pedir aumento" (aquele é sobre algo que já foi comprado e precisa de
  // mais). Sem trava de data/hora: pode lançar, editar (cancelar e relançar)
  // a qualquer momento — inclusive pra um dia futuro, já que a ideia é
  // avisar ANTES da compra.
  const [dataNovoPedido, setDataNovoPedido] = useState(todayISO());
  const [mostrarFormPedido, setMostrarFormPedido] = useState(false);
  const [produtoNovoPedido, setProdutoNovoPedido] = useState(cadastros.produtos[0]?.nome || "");
  const [qtdNovoPedido, setQtdNovoPedido] = useState("");
  const [obsNovoPedido, setObsNovoPedido] = useState("");
  // Produtos já adicionados à lista deste pedido (cada um vira um pedido).
  const [itensNovoPedido, setItensNovoPedido] = useState([]);
  const [enviandoPedido, setEnviandoPedido] = useState(false);

  const minhasCompras = transacoes.compras.filter(
    (c) => minhasEmpresas.includes(c.clienteDestino) && c.data === dataSelecionada
  );
  // Lista única (não separada por produtor) e ordenada só pelo nome do
  // produto — igual ao Extrato por Cliente. Assim o produto que ele
  // procura (ex.: Abacate) sempre aparece no mesmo lugar, não importa de
  // qual produtor veio; o produtor aparece só como legenda embaixo do item.
  const itensOrdenados = [...minhasCompras].sort((a, b) =>
    (a.produto || "").localeCompare(b.produto || "", "pt-BR")
  );
  const totalQtd = minhasCompras.reduce((s, c) => s + caixasEquivalentes(c, cadastros.produtos), 0);
  const totalValor = minhasCompras.reduce((s, c) => s + Number(c.valorFinal || c.valorTotal), 0);

  const meusPedidosAumento = (transacoes.pedidosAumento || [])
    .filter((p) => minhasEmpresas.includes(p.clienteId))
    .sort((a, b) => (b.criadoEm || "").localeCompare(a.criadoEm || ""));

  // Mesma lógica de comparação do Dashboard: o status não é marcado por
  // ninguém, é calculado batendo a quantidade pedida com a soma do que já
  // foi lançado em compras pra essa empresa, nesse dia, com o mesmo nome de
  // produto (sem diferenciar maiúscula/minúscula).
  // Pedido de um dia já finalizado (conferência fechada) não aparece mais na notificação.
  const diasFechadosPedidos = [
    ...new Set([
      ...(transacoes.diasFinalizados || []),
      ...(transacoes.compras || []).map((c) => c.fechadaEm).filter(Boolean),
    ]),
  ];
  const meusPedidosDistribuidor = (transacoes.pedidosDistribuidor || [])
    .filter((p) => minhasEmpresas.includes(p.clienteId))
    .filter((p) => !diasFechadosPedidos.some((d) => d >= p.data))
    .map((p) => ({ ...p, ...situacaoPedidoDistribuidor(p, transacoes.compras) }))
    .sort(
      (a, b) =>
        (b.data || "").localeCompare(a.data || "") ||
        (a.produto || "").localeCompare(b.produto || "", "pt-BR")
    );

  const linhaNovoPedidoValida = (produto, qtd) => !!produto && Number(qtd) > 0;
  const qtdPedidosLancar = itensNovoPedido.length + (linhaNovoPedidoValida(produtoNovoPedido, qtdNovoPedido) ? 1 : 0);

  const adicionarItemNovoPedido = () => {
    if (!linhaNovoPedidoValida(produtoNovoPedido, qtdNovoPedido)) {
      showToast("Escolha o produto e a quantidade");
      return;
    }
    setItensNovoPedido((lista) => [
      ...lista,
      { id: uid(), produto: produtoNovoPedido, quantidade: Number(qtdNovoPedido), observacao: obsNovoPedido.trim() },
    ]);
    setQtdNovoPedido("");
    setObsNovoPedido("");
  };

  const removerItemNovoPedido = (id) => setItensNovoPedido((lista) => lista.filter((l) => l.id !== id));

  const enviarPedidoDistribuidor = async () => {
    const lista = [...itensNovoPedido];
    if (linhaNovoPedidoValida(produtoNovoPedido, qtdNovoPedido)) {
      lista.push({ id: uid(), produto: produtoNovoPedido, quantidade: Number(qtdNovoPedido), observacao: obsNovoPedido.trim() });
    } else if (qtdNovoPedido || obsNovoPedido.trim()) {
      showToast("Preencha a quantidade do produto atual, ou apague o que digitou");
      return;
    }
    if (lista.length === 0) {
      showToast("Escolha o produto e a quantidade");
      return;
    }
    // Pede confirmação com o resumo, pra não enviar sem querer.
    const resumoPedido = lista
      .map((l) => `• ${l.produto} — ${l.quantidade} ${unidadeDoProduto(l.produto, cadastros.produtos)}`)
      .join("\n");
    const confirmou = window.confirm(
      `Está pronto para enviar ${lista.length === 1 ? "o pedido" : `os ${lista.length} pedidos`}?\n\n${resumoPedido}\n\nConfira as quantidades antes de confirmar.`
    );
    if (!confirmou) return;
    setEnviandoPedido(true);
    const novos = lista.map((l) => ({
      id: uid(),
      clienteId: minhasEmpresas[0],
      distribuidorNome: soMeuNome,
      produto: l.produto,
      quantidade: l.quantidade,
      observacao: l.observacao,
      data: dataNovoPedido,
      criadoEm: new Date().toISOString(),
    }));
    await persistTabelaTransacao("pedidosDistribuidor", [...novos, ...(transacoes.pedidosDistribuidor || [])]);
    setItensNovoPedido([]);
    setQtdNovoPedido("");
    setObsNovoPedido("");
    setMostrarFormPedido(false);
    setEnviandoPedido(false);
    showToast(novos.length > 1 ? `${novos.length} pedidos enviados!` : "Pedido enviado!");
  };

  const removerPedidoDistribuidor = async (id) => {
    // Botão pequeno, fácil de esbarrar — pede confirmação antes de apagar.
    const pedido = (transacoes.pedidosDistribuidor || []).find((p) => p.id === id);
    if (!pedido) return;
    const unidade = unidadeDoProduto(pedido.produto, cadastros.produtos);
    const { compradoQtd } = situacaoPedidoDistribuidor(pedido, transacoes.compras);
    const aviso = compradoQtd > 0
      ? `Este pedido já tem ${Number(compradoQtd.toFixed(3))} ${unidade} comprado. Deseja realmente excluir o pedido?\n\n${pedido.produto} · ${pedido.quantidade} ${unidade}\n\n(A compra já lançada continua valendo.)`
      : `Deseja realmente excluir este pedido?\n\n${pedido.produto} · ${pedido.quantidade} ${unidade}`;
    if (!window.confirm(aviso)) return;
    const next = (transacoes.pedidosDistribuidor || []).filter((p) => p.id !== id);
    await persistTabelaTransacao("pedidosDistribuidor", next);
    showToast("Pedido removido");
  };

  const enviarPedido = async () => {
    if (!produtoPedido || !qtdPedido || Number(qtdPedido) <= 0) {
      showToast("Escolha o produto e a quantidade");
      return;
    }
    setEnviando(true);
    const novo = {
      id: uid(),
      clienteId: minhasEmpresas[0],
      distribuidorNome: soMeuNome,
      produto: produtoPedido,
      quantidadeExtra: Number(qtdPedido),
      observacao: obsPedido.trim(),
      data: todayISO(),
      status: "pendente",
      criadoEm: new Date().toISOString(),
    };
    await persistTabelaTransacao("pedidosAumento", [novo, ...(transacoes.pedidosAumento || [])]);
    setQtdPedido("");
    setObsPedido("");
    setMostrarForm(false);
    setEnviando(false);
    showToast("Pedido enviado!");
  };

  const cancelarPedido = async (id) => {
    const pedidoAum = (transacoes.pedidosAumento || []).find((p) => p.id === id);
    if (!window.confirm(`Deseja realmente cancelar este pedido de aumento?${pedidoAum?.produto ? `\n\n${pedidoAum.produto}` : ""}`)) return;
    const next = (transacoes.pedidosAumento || []).filter((p) => p.id !== id);
    await persistTabelaTransacao("pedidosAumento", next);
    showToast("Pedido cancelado");
  };

  if (minhasEmpresas.length === 0) {
    return (
      <Card>
        <p className="text-sm" style={{ color: C.inkSoft }}>
          Seu acesso de Distribuidor ainda não está vinculado a nenhuma
          empresa. Peça pra quem administra vincular seu nome em Contas →
          Gerenciar Acesso.
        </p>
      </Card>
    );
  }

  return (
    <div>
      <p className="text-xs mb-3" style={{ color: C.inkSoft }}>
        Aqui você vê o que está sendo comprado pra você — só visualização. Se
        precisar de mais quantidade ou de algo que ainda não está na lista,
        use "Pedir aumento".
      </p>

      <Field label="Ver pedidos deste dia">
        <TextInput
          type="date"
          value={dataSelecionada}
          onChange={(e) => setDataSelecionada(e.target.value)}
          max={todayISO()}
        />
      </Field>

      <div className="flex items-center justify-between mb-2 mt-3">
        <SectionTitle icon={Package}>Seus Itens</SectionTitle>
        <div className="text-xs font-bold" style={{ color: C.inkSoft, fontFamily: monoFont }}>
          {totalQtd.toFixed(1).replace(/\.0$/, "")} CX · {fmtMoney(totalValor)}
        </div>
      </div>

      {minhasCompras.length === 0 ? (
        <Card>
          <p className="text-sm" style={{ color: C.inkSoft }}>
            {dataSelecionada === todayISO()
              ? "Nenhum item registrado hoje."
              : `Nenhum item registrado em ${fmtDate(dataSelecionada)}.`}
          </p>
        </Card>
      ) : (
        <div className="flex flex-col gap-2 mb-4">
          {itensOrdenados.map((c) => {
            const produtor = cadastros.produtores.find((p) => p.id === c.produtorId);
            const unidadeItem = unidadeDoProduto(c.produto, cadastros.produtos);
            const mostrarCx = unidadeItem !== "CX" && Number(c.quantidadeCaixas) > 0;
            return (
              <Card key={c.id} style={{ background: C.cardAlt }}>
                <div className="flex justify-between">
                  <div>
                    <div className="font-bold text-sm">{c.produto}</div>
                    <div className="text-xs" style={{ color: C.inkSoft }}>{produtor?.nome || "—"}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-sm">
                      {c.quantidade} {unidadeItem}
                      {mostrarCx && ` (${c.quantidadeCaixas} CX)`}
                    </div>
                    <div className="text-xs" style={{ fontFamily: monoFont, color: C.inkSoft }}>
                      {fmtMoney(c.valorUnit)} un
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between mb-2 mt-5">
        <SectionTitle icon={ClipboardCheck}>Fazer Pedido</SectionTitle>
      </div>
      <p className="text-xs mb-2" style={{ color: C.inkSoft }}>
        Lance aqui o que você quer que seja comprado, antes da compra
        acontecer — em vez de mandar por papel ou WhatsApp. Depois você vê
        aqui mesmo o que já foi comprado e o que ainda falta.
      </p>

      {!mostrarFormPedido ? (
        <PrimaryButton onClick={() => setMostrarFormPedido(true)} icon={ClipboardCheck} tone="green">
          Novo Pedido
        </PrimaryButton>
      ) : (
        <Card style={{ background: C.greenSoft || C.cardAlt }}>
          <div className="font-bold text-sm mb-2">Novo pedido</div>
          <Field label="Para qual dia">
            <TextInput
              type="date"
              value={dataNovoPedido}
              onChange={(e) => setDataNovoPedido(e.target.value)}
            />
          </Field>
          <Field label="Produto">
            <Select value={produtoNovoPedido} onChange={(e) => setProdutoNovoPedido(e.target.value)}>
              {[...cadastros.produtos].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR")).map((p) => (
                <option key={p.id} value={p.nome}>
                  {p.nome} · {p.unidade === "KG" ? "por quilo" : p.unidade === "UN" ? "por unidade" : "por caixa"}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={`Quantidade desejada (${(() => { const u = unidadeDoProduto(produtoNovoPedido, cadastros.produtos); return u === "KG" ? "quilos" : u === "UN" ? "unidades" : "caixas"; })()})`}>
            <TextInput
              type="number"
              inputMode="decimal"
              value={qtdNovoPedido}
              onChange={(e) => setQtdNovoPedido(e.target.value)}
              placeholder="Ex: 20"
            />
          </Field>
          <Field label="Observação (opcional)">
            <TextInput
              value={obsNovoPedido}
              onChange={(e) => setObsNovoPedido(e.target.value)}
              placeholder="Ex: se tiver bem maduro"
            />
          </Field>
          <button
            onClick={adicionarItemNovoPedido}
            className="w-full mb-3 py-2 rounded-lg text-xs font-bold"
            style={{ border: `1.5px dashed ${C.green700}`, color: C.green700, opacity: linhaNovoPedidoValida(produtoNovoPedido, qtdNovoPedido) ? 1 : 0.55 }}
          >
            ＋ Adicionar outro produto ({itensNovoPedido.length} na lista)
          </button>
          <ItensPendentes
            cabecalho={`Lista do pedido · ${dataNovoPedido === todayISO() ? "hoje" : fmtDate(dataNovoPedido)}`}
            itens={itensNovoPedido.map((l) => ({
              id: l.id,
              titulo: l.produto,
              detalhe: `${l.quantidade} ${unidadeDoProduto(l.produto, cadastros.produtos)}${l.observacao ? ` · ${l.observacao}` : ""}`,
              valor: "",
            }))}
            onRemover={removerItemNovoPedido}
          />
          <div className="flex gap-3 mt-1">
            <PrimaryButton onClick={enviarPedidoDistribuidor} disabled={enviandoPedido || qtdPedidosLancar === 0} icon={Check} tone="green">
              {enviandoPedido ? "Enviando..." : qtdPedidosLancar > 1 ? `Enviar ${qtdPedidosLancar} pedidos` : "Enviar Pedido"}
            </PrimaryButton>
            <button onClick={() => { setItensNovoPedido([]); setMostrarFormPedido(false); }} className="text-xs font-bold" style={{ color: C.inkSoft }}>
              Cancelar
            </button>
          </div>
        </Card>
      )}

      {meusPedidosDistribuidor.length > 0 && (
        <div className="flex flex-col gap-2 mt-3">
          {meusPedidosDistribuidor.map((p) => (
            <Card key={p.id}>
              <div className="flex justify-between items-start">
                <div>
                  <div className="font-bold text-sm">
                    {p.produto} · pediu {p.quantidade} {unidadeDoProduto(p.produto, cadastros.produtos)}
                    {p.situacao === "parcial" && ` · comprou ${Number(p.compradoQtd.toFixed(3))} · faltam ${Number(p.faltaQtd.toFixed(3))}`}
                  </div>
                  {p.observacao && (
                    <div className="text-xs mt-0.5" style={{ color: C.inkSoft }}>
                      "{p.observacao}"
                    </div>
                  )}
                  <div className="text-xs mt-0.5" style={{ color: C.inkSoft }}>{fmtDate(p.data)}</div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Badge tone={p.situacao === "atendido" ? "ok" : p.situacao === "parcial" ? "warn" : "danger"}>
                    {p.situacao === "atendido" ? "comprado" : p.situacao === "parcial" ? "parcial" : "falta comprar"}
                  </Badge>
                  <button onClick={() => removerPedidoDistribuidor(p.id)} className="text-xs font-bold" style={{ color: C.rust }}>
                    Remover
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* "Pedir aumento" removido do login do distribuidor: aumento agora é um novo pedido normal. */}
      {false && (
      <>
      <div className="flex items-center justify-between mb-2 mt-5">
        <SectionTitle icon={ArrowUpCircle}>Pedir Aumento</SectionTitle>
      </div>
      {!mostrarForm ? (
        <PrimaryButton onClick={() => setMostrarForm(true)} icon={ArrowUpCircle} tone="amber">
          Pedir aumento
        </PrimaryButton>
      ) : (
        <Card style={{ background: C.amberSoft }}>
          <div className="font-bold text-sm mb-2">Pedir aumento de quantidade</div>
          <Field label="Produto">
            <Select value={produtoPedido} onChange={(e) => setProdutoPedido(e.target.value)}>
              {cadastros.produtos.map((p) => (
                <option key={p.id} value={p.nome}>
                  {p.nome}
                </option>
              ))}
            </Select>
            <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
              Pode escolher um produto que já está na sua lista de hoje (pra
              aumentar) ou um novo que ainda não pediu.
            </div>
          </Field>
          <Field label="Quantidade extra desejada">
            <TextInput
              type="number"
              inputMode="decimal"
              value={qtdPedido}
              onChange={(e) => setQtdPedido(e.target.value)}
              placeholder="Ex: 10"
            />
          </Field>
          <Field label="Observação (opcional)">
            <TextInput
              value={obsPedido}
              onChange={(e) => setObsPedido(e.target.value)}
              placeholder="Ex: pra entrega de sexta"
            />
          </Field>
          <div className="flex gap-3 mt-1">
            <PrimaryButton onClick={enviarPedido} disabled={enviando} icon={Check} tone="green">
              {enviando ? "Enviando..." : "Enviar Pedido"}
            </PrimaryButton>
            <button onClick={() => setMostrarForm(false)} className="text-xs font-bold" style={{ color: C.inkSoft }}>
              Cancelar
            </button>
          </div>
        </Card>
      )}
      </>
      )}

      {meusPedidosAumento.length > 0 && (
        <>
          <SectionTitle icon={ArrowUpCircle} style={{ marginTop: 20 }}>
            Seus Pedidos de Aumento
          </SectionTitle>
          <div className="flex flex-col gap-2">
            {meusPedidosAumento.map((p) => (
              <Card key={p.id}>
                <div className="flex justify-between items-start">
                  <div>
                    <div className="font-bold text-sm">
                      {p.produto} · +{p.quantidadeExtra}
                    </div>
                    {p.observacao && (
                      <div className="text-xs mt-0.5" style={{ color: C.inkSoft }}>
                        "{p.observacao}"
                      </div>
                    )}
                    <div className="text-xs mt-0.5" style={{ color: C.inkSoft }}>{fmtDate(p.data)}</div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge tone={p.status === "pendente" ? "warn" : "ok"}>
                      {p.status === "pendente" ? "pendente" : "atendido"}
                    </Badge>
                    {p.status === "pendente" && (
                      <button onClick={() => cancelarPedido(p.id)} className="text-xs font-bold" style={{ color: C.rust }}>
                        Cancelar
                      </button>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Conferência de Compras (cargueiro tica recebimento)                    */
/* ---------------------------------------------------------------------- */
function ConferenciaComprasTab({ cadastros, transacoes, persistTransacoes, persistTabelaTransacao, persistVariasTabelasTransacao, showToast, setRecibo, soMeuNome }) {
  const produtorNome = (id) => cadastros.produtores.find((p) => p.id === id)?.nome || "—";
  const [conferindoId, setConferindoId] = useState(null);
  const [filtroCliente, setFiltroCliente] = useState(""); // "" = mostrar todas as empresas
  const [expandidoPendente, setExpandidoPendente] = useState(null); // id do cliente aberto em "A conferir"
  const [expandidoConferida, setExpandidoConferida] = useState(null); // id do cliente aberto em "Conferidas"
  const [dataConferidas, setDataConferidas] = useState(todayISO()); // Conferidas só mostra o dia selecionado, começando em hoje

  const norm = (s) => (s || "").trim().toLowerCase();
  // Antes, a visibilidade de cada conferente dependia só do texto solto no
  // campo "cargueiro" de cada compra — o que podia ficar desatualizado ou
  // capturar compra de empresa errada. Agora a fonte confiável é o vínculo
  // feito em Contas → Gerenciar Acesso (clientesIds): o conferente só vê as
  // empresas que estão marcadas pra ele ali, ponto. O nome no "cargueiro"
  // ainda serve de reforço manual pra casos sem empresa vinculável (ex.:
  // compra Para Estoque).
  const meuRegistro = soMeuNome
    ? normalizarEquipe(cadastros.compradoresVendedores).find(
        (e) => e.funcao === "conferente" && norm(e.nome) === norm(soMeuNome)
      )
    : null;
  const minhasEmpresas = meuRegistro?.clientesIds || [];
  const ehMinha = (c) => {
    if (!soMeuNome) return true; // gestor vê tudo
    if (c.clienteDestino !== "ESTOQUE") {
      // Empresa real: só o vínculo de Gerenciar Acesso decide — nunca o texto
      // solto do "cargueiro". Sem isso, uma compra de outra empresa que por
      // acaso tenha o nome do conferente anotado no cargueiro (ex.: ele
      // carregou aquela caixa também) aparecia pra ele mesmo sem autorização.
      return minhasEmpresas.includes(c.clienteDestino);
    }
    // "Para Estoque" não tem empresa pra vincular, então aqui sim vale o
    // reforço manual pelo nome no cargueiro.
    return !!(c.cargueiro && norm(c.cargueiro) === norm(soMeuNome));
  };

  const nomeCliente = (id) =>
    id === "ESTOQUE" ? "Estoque" : cadastros.clientes.find((cl) => cl.id === id)?.nome || "—";

  const ordenarClientes = (ids) =>
    [...ids].sort((a, b) => {
      if (a === "ESTOQUE") return -1;
      if (b === "ESTOQUE") return 1;
      return nomeCliente(a).localeCompare(nomeCliente(b), "pt-BR");
    });

  const todasMinhas = transacoes.compras.filter(ehMinha);
  const pendentesTodas = todasMinhas.filter((c) => !c.entregaConfirmada);
  // "Conferidas" só mostra o dia selecionado — o que já foi finalizado não fica
  // acumulando aqui pra sempre; pra revisar um dia anterior, é só trocar a data.
  // Hoje também mostra as conferidas de dias anteriores que ainda não foram finalizadas (ex.: pedido de sábado),
  // senão elas somem da lista assim que são conferidas.
  const confirmadasTodas = todasMinhas.filter(
    (c) => c.entregaConfirmada && compraNoDiaOuPendente(c, dataConferidas, transacoes.diasFinalizados)
  );

  // Empresas/clientes disponíveis pra filtrar (a partir do que está pendente pra este conferente)
  const empresasDisponiveis = ordenarClientes([...new Set(pendentesTodas.map((c) => c.clienteDestino))]);

  const pendentes = filtroCliente ? pendentesTodas.filter((c) => c.clienteDestino === filtroCliente) : pendentesTodas;
  const confirmadas = filtroCliente ? confirmadasTodas.filter((c) => c.clienteDestino === filtroCliente) : confirmadasTodas;

  // Mesmo padrão da Folha de Pedido/Carga/Vale: dentro de cada empresa, os
  // itens vêm em ordem alfabética por produto — assim quem tá conferindo
  // acha rápido, sem depender de qual produtor entrou primeiro na compra.
  const agruparPorCliente = (lista) =>
    ordenarClientes([...new Set(lista.map((c) => c.clienteDestino))]).map((id) => ({
      id,
      nome: nomeCliente(id),
      itens: lista
        .filter((c) => c.clienteDestino === id)
        .sort((a, b) => (a.produto || "").localeCompare(b.produto || "", "pt-BR")),
    }));

  // Finalização junta TODAS as compras (não de estoque, não canceladas) de dias que ainda não foram finalizados.
  // Assim um pedido feito no sábado pra carregar na segunda fica na lista até a conferência de segunda ser
  // finalizada, e entra com a data da finalização.
  const hoje = todayISO();
  const diasFinalizados = transacoes.diasFinalizados || [];
  const jaFinalizadoHoje = diasFinalizados.includes(hoje) || (transacoes.compras || []).some((c) => c.fechadaEm === hoje);
  // "fechadaEm" marca a compra que já entrou num fechamento. Compra lançada depois do fechamento
  // (mesmo no mesmo dia) não tem essa marca e entra no próximo fechamento.
  // Só compras a partir de 21/11/2026. Compras antigas que nunca foram fechadas (ex.: de setembro)
  // não voltam para a conferência de hoje.
  const comprasParaFinalizar = transacoes.compras.filter(
    (c) => c.clienteDestino !== "ESTOQUE" && !c.cancelada && !c.fechadaEm && c.data >= "2026-11-21"
  );
  const pendentesParaFinalizar = comprasParaFinalizar.filter((c) => !c.entregaConfirmada);
  const podeFinalizarHoje =
    comprasParaFinalizar.length > 0 && pendentesParaFinalizar.length === 0 && !jaFinalizadoHoje;

  const finalizarConferencia = async () => {
    if (jaFinalizadoHoje) {
      showToast("A conferência de hoje já foi finalizada");
      return;
    }
    if (comprasParaFinalizar.length === 0) {
      showToast("Nenhuma compra pra finalizar");
      return;
    }
    if (pendentesParaFinalizar.length > 0) {
      showToast("Ainda tem compra pendente de conferência");
      return;
    }
    try {
      // Compras de dias anteriores (ex.: pedido de sábado) passam a ter a data de hoje, a da finalização
      const idsFinalizar = new Set(comprasParaFinalizar.map((c) => c.id));
      const comprasFinal = comprasParaFinalizar.map((c) => (c.data === hoje ? c : { ...c, data: hoje }));
      // 1) Folha de Pedido — todos os clientes, agrupados
      gerarPDFFolhaPedido(comprasFinal, hoje, cadastros);
      // 2) Vales só das compras cujo FORNECEDOR (produtor) paga PIX ou Dinheiro (sem boleto).
      // Produtor sem forma de pagamento definida (cadastro antigo) continua gerando vale, por segurança.
      const comprasSemBoleto = comprasFinal.filter((c) => {
        const produtor = cadastros.produtores.find((p) => p.id === c.produtorId);
        return !produtor?.pagamento || produtor.pagamento !== "BOLETO";
      });
      if (comprasSemBoleto.length > 0) {
        gerarPDFVales(comprasSemBoleto, hoje, cadastros);
      }
      // Grava a nova data nas compras que entraram e marca o dia como finalizado (trava pra não gerar de novo)
      const nextCompras = transacoes.compras.map((c) =>
        idsFinalizar.has(c.id) ? { ...c, data: hoje, fechadaEm: hoje } : c
      );
      await persistVariasTabelasTransacao({
        compras: nextCompras,
        diasFinalizados: [...new Set([...diasFinalizados, hoje])],
      });
      showToast("Conferência finalizada — documentos gerados");
    } catch (erro) {
      showToast(`Erro ao finalizar conferência: ${(erro && erro.message) || "tente de novo"}`);
    }
  };

  const confirmar = async (compraId, quantidadeRecebida) => {
    const nextCompras = transacoes.compras.map((c) => {
      if (c.id !== compraId) return c;
      const divergencia = Number(quantidadeRecebida) - Number(c.quantidade);
      return {
        ...c,
        entregaConfirmada: true,
        quantidadeRecebida: Number(quantidadeRecebida),
        divergencia,
      };
    });
    await persistTabelaTransacao("compras", nextCompras);
    setConferindoId(null);
    showToast("Recebimento confirmado");
  };

  const desconfirmar = async (compraId) => {
    const nextCompras = transacoes.compras.map((c) =>
      c.id === compraId
        ? { ...c, entregaConfirmada: false, quantidadeRecebida: null, divergencia: null }
        : c
    );
    await persistTabelaTransacao("compras", nextCompras);
    showToast("Confirmação removida");
  };

  const ConferirForm = ({ c }) => {
    const [qtd, setQtd] = useState(String(c.quantidade));
    const divergencia = Number(qtd) - Number(c.quantidade);
    const unidadeC = unidadeDoProduto(c.produto, cadastros.produtos);
    const mostrarCaixasC = unidadeC !== "CX" && Number(c.quantidadeCaixas) > 0;
    return (
      <Card key={c.id}>
        <div className="font-bold text-sm">{c.produto}</div>
        <div className="text-xs mb-3" style={{ color: C.inkSoft }}>
          {produtorNome(c.produtorId)} · pedido: {c.quantidade} {unidadeC}
          {mostrarCaixasC && ` (${c.quantidadeCaixas} CX)`} · {fmtDate(c.data)}
        </div>
        <Field label="Quantidade Recebida">
          <TextInput
            type="number"
            inputMode="decimal"
            value={qtd}
            onChange={(e) => setQtd(e.target.value)}
            autoFocus
          />
        </Field>
        {divergencia !== 0 && qtd !== "" && (
          <div
            className="flex items-center gap-2 text-xs font-bold mb-3 px-2 py-1.5 rounded"
            style={{ background: C.rustSoft, color: C.rust }}
          >
            <AlertTriangle size={14} />
            Divergência de {divergencia > 0 ? "+" : ""}
            {divergencia} {unidadeDoProduto(c.produto, cadastros.produtos)} em relação ao pedido
          </div>
        )}
        <div className="flex gap-2">
          <PrimaryButton onClick={() => confirmar(c.id, qtd)} icon={Check} tone="green">
            Confirmar Recebimento
          </PrimaryButton>
        </div>
        <button
          onClick={() => setConferindoId(null)}
          className="w-full text-center text-xs font-bold mt-3"
          style={{ color: C.inkSoft }}
        >
          Cancelar
        </button>
      </Card>
    );
  };

  const CompraRow = ({ c }) => {
    if (conferindoId === c.id) return <ConferirForm c={c} />;
    const temDivergencia = c.entregaConfirmada && c.divergencia !== null && c.divergencia !== 0;
    const unidadeC = unidadeDoProduto(c.produto, cadastros.produtos);
    const mostrarCaixasC = unidadeC !== "CX" && Number(c.quantidadeCaixas) > 0;
    return (
      <Card key={c.id}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex-1">
            <div className="font-bold text-sm">{c.produto}</div>
            <div className="text-xs" style={{ color: C.inkSoft }}>
              {produtorNome(c.produtorId)} · pedido: {c.quantidade} {unidadeC}
              {mostrarCaixasC && ` (${c.quantidadeCaixas} CX)`} · {fmtDate(c.data)}
            </div>
            {c.cargueiro && (
              <div className="text-xs" style={{ color: C.inkSoft }}>
                Cargueiro: {c.cargueiro || "—"}
              </div>
            )}
            {c.entregaConfirmada && (
              <div className="text-xs mt-0.5" style={{ color: C.inkSoft }}>
                Recebido: {c.quantidadeRecebida} {unidadeDoProduto(c.produto, cadastros.produtos)}
              </div>
            )}
            {setRecibo && (
              <button
                onClick={() => setRecibo({ tipo: "compra", item: c })}
                className="text-xs font-bold mt-1.5"
                style={{ color: C.amber500 }}
              >
                Imprimir pedido
              </button>
            )}
          </div>
          <button
            onClick={() =>
              c.entregaConfirmada ? desconfirmar(c.id) : setConferindoId(c.id)
            }
            className="flex flex-col items-center gap-1 flex-shrink-0"
          >
            <span
              className="flex items-center justify-center rounded-md"
              style={{
                width: 30,
                height: 30,
                background: c.entregaConfirmada ? C.green700 : C.cardAlt,
                border: `2px solid ${c.entregaConfirmada ? C.green700 : C.line}`,
              }}
            >
              {c.entregaConfirmada && <Check size={18} color="#fff" />}
            </span>
            <span className="text-xs font-bold" style={{ color: C.inkSoft }}>
              OK Entrega
            </span>
          </button>
        </div>
        {temDivergencia && (
          <div
            className="flex items-center gap-2 text-xs font-bold mt-2 pt-2 border-t px-1"
            style={{ color: C.rust, borderColor: C.line }}
          >
            <AlertTriangle size={14} />
            Divergência de {c.divergencia > 0 ? "+" : ""}
            {c.divergencia} {unidadeDoProduto(c.produto, cadastros.produtos)} em relação ao pedido
          </div>
        )}
      </Card>
    );
  };

  const GrupoClienteBloco = ({ grupo, expandido, onToggle }) => {
    const aberto = expandido === grupo.id;
    const qtdItens = grupo.itens.length;
    return (
      <div key={grupo.id} className="mb-2">
        <button
          onClick={() => onToggle(aberto ? null : grupo.id)}
          className="w-full font-bold text-xs uppercase tracking-wide px-3 py-2.5 rounded-lg flex items-center justify-between gap-1.5"
          style={{
            background: grupo.id === "ESTOQUE" ? C.green700 : C.blue600,
            color: "#fff",
          }}
        >
          <span className="flex items-center gap-1.5">
            {grupo.id === "ESTOQUE" ? "📦" : "👤"} {grupo.nome}
          </span>
          <span className="flex items-center gap-1.5 normal-case font-bold" style={{ opacity: 0.9 }}>
            {qtdItens} {qtdItens === 1 ? "item" : "itens"}
            <ChevronRight
              size={16}
              style={{ transform: aberto ? "rotate(90deg)" : "none", transition: "transform 0.15s" }}
            />
          </span>
        </button>
        {aberto && (
          <div className="flex flex-col gap-2 mt-2">
            {grupo.itens.map((c) => (
              <CompraRow key={c.id} c={c} />
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div>
      <p className="text-xs mb-3" style={{ color: C.inkSoft }}>
        {soMeuNome
          ? "Suas compras pra conferir, separadas por empresa/cliente."
          : "Lista de compras pra o cargueiro conferir a quantidade recebida e marcar quando a mercadoria chegar no pátio."}
      </p>

      {soMeuNome && empresasDisponiveis.length > 1 && (
        <div className="flex gap-2 overflow-x-auto mb-4 pb-1">
          <button
            onClick={() => setFiltroCliente("")}
            className="px-3 py-2 rounded-lg text-xs font-bold flex-shrink-0"
            style={{
              background: !filtroCliente ? C.green700 : C.cardAlt,
              color: !filtroCliente ? "#fff" : C.ink,
              border: `1px solid ${!filtroCliente ? C.green700 : C.line}`,
            }}
          >
            Todas as empresas
          </button>
          {empresasDisponiveis.map((id) => (
            <button
              key={id}
              onClick={() => setFiltroCliente(id)}
              className="px-3 py-2 rounded-lg text-xs font-bold flex-shrink-0"
              style={{
                background: filtroCliente === id ? C.green700 : C.cardAlt,
                color: filtroCliente === id ? "#fff" : C.ink,
                border: `1px solid ${filtroCliente === id ? C.green700 : C.line}`,
              }}
            >
              {nomeCliente(id)}
            </button>
          ))}
        </div>
      )}

      {setRecibo && (
        <Card
          className="mb-4"
          style={{ background: jaFinalizadoHoje ? C.cardAlt : podeFinalizarHoje ? C.green700 : C.cardAlt }}
        >
          <div
            className="text-sm font-bold mb-1"
            style={{ color: jaFinalizadoHoje ? C.green700 : podeFinalizarHoje ? "#fff" : C.ink }}
          >
            {jaFinalizadoHoje ? "✅ Conferência de Hoje Finalizada" : "Finalizar Conferência"}
          </div>
          <div
            className="text-xs mb-3"
            style={{ color: podeFinalizarHoje ? "rgba(255,255,255,0.75)" : C.inkSoft }}
          >
            {jaFinalizadoHoje
              ? "Os documentos já foram gerados hoje. Se excluir ou adicionar compras depois disso, baixe de novo manualmente pela Requisição."
              : comprasParaFinalizar.length === 0
              ? "Nenhuma compra pendente de finalizar."
              : podeFinalizarHoje
              ? `${comprasParaFinalizar.length} compra(s) já conferida(s). Pronto pra finalizar.`
              : `Faltam ${pendentesParaFinalizar.length} compra(s) pra conferir.`}
          </div>
          {/* Depois de finalizado, o botão fica visível mas inativo, pra ninguém achar que não fez */}
          {(
            <button
              onClick={finalizarConferencia}
              disabled={!podeFinalizarHoje}
              className="w-full flex items-center justify-center gap-2 rounded-lg py-2.5 font-bold text-sm"
              style={{
                background: podeFinalizarHoje ? C.amber500 : "#3A4A41",
                color: podeFinalizarHoje ? C.green900 : C.inkSoft,
                cursor: jaFinalizadoHoje ? "not-allowed" : undefined,
                opacity: jaFinalizadoHoje ? 0.7 : 1,
              }}
            >
              <ClipboardCheck size={16} />
              {jaFinalizadoHoje ? "✅ Finalizado — documentos já gerados" : "Finalizar e Gerar Documentos"}
            </button>
          )}
          {!jaFinalizadoHoje && (
            <div className="text-xs mt-2" style={{ color: podeFinalizarHoje ? "rgba(255,255,255,0.6)" : C.inkSoft }}>
              Gera a Folha de Pedido de todos os clientes + os Vales dos clientes que pagam PIX ou Dinheiro (sem boleto). Compras de dias anteriores que ainda não foram finalizadas (ex.: pedido de sábado pra carregar segunda) entram junto, com a data de hoje. Só funciona quando tudo estiver conferido, e só roda uma vez por dia.
            </div>
          )}
        </Card>
      )}

      <SectionTitle icon={ClipboardCheck}>A conferir</SectionTitle>
      {pendentes.length === 0 ? (
        <Card>
          <p className="text-sm" style={{ color: C.inkSoft }}>
            {soMeuNome
              ? "Nenhuma compra pendente atribuída a você."
              : "Nenhuma compra pendente de conferência."}
          </p>
        </Card>
      ) : (
        (() => {
          const gruposPendentes = agruparPorCliente(pendentes);
          const forcarUnico = gruposPendentes.length === 1 ? gruposPendentes[0].id : null;
          return gruposPendentes.map((grupo) => (
            <GrupoClienteBloco
              key={grupo.id}
              grupo={grupo}
              expandido={forcarUnico || expandidoPendente}
              onToggle={setExpandidoPendente}
            />
          ));
        })()
      )}

      <SectionTitle icon={Check}>Conferidas</SectionTitle>
      <Field label="Ver conferidas do dia">
        <TextInput
          type="date"
          value={dataConferidas}
          onChange={(e) => setDataConferidas(e.target.value)}
          max={todayISO()}
        />
      </Field>
      {confirmadas.length === 0 ? (
        <Card>
          <p className="text-sm" style={{ color: C.inkSoft }}>
            Nenhuma compra conferida em {fmtDate(dataConferidas)}.
          </p>
        </Card>
      ) : (
        (() => {
          const gruposConferidas = agruparPorCliente(confirmadas);
          const forcarUnico = gruposConferidas.length === 1 ? gruposConferidas[0].id : null;
          return gruposConferidas.map((grupo) => (
            <GrupoClienteBloco
              key={grupo.id}
              grupo={grupo}
              expandido={forcarUnico || expandidoConferida}
              onToggle={setExpandidoConferida}
            />
          ));
        })()
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Estoque Tab                                                            */
/* ---------------------------------------------------------------------- */
const MOTIVOS_PERDA = ["Deterioração", "Quebra/Dano", "Vencido", "Outro"];

function EstoqueTab({ estoquePorProduto, cadastros, transacoes, persistTransacoes, persistCadastros, persistTabelaCadastro, showToast }) {
  const [view, setView] = useState("estoque");
  const [q, setQ] = useState("");
  const [editandoProdutoId, setEditandoProdutoId] = useState(null);
  const [zeradosAbertos, setZeradosAbertos] = useState(false);
  const buscados = estoquePorProduto.filter((p) => (p.nome || "").toLowerCase().includes(q.toLowerCase()));
  // Saldo positivo fica sempre visível — é o que interessa no dia a dia.
  // Zerado ou negativo (sem estoque) vai pra dentro da cascata, e some da
  // frente sozinho quando alguém compra/carrega e o saldo volta a ficar
  // positivo, porque recalcula a cada carregamento.
  const positivos = buscados.filter((p) => p.saldo > 0);
  const zeradosOuNegativos = buscados.filter((p) => p.saldo <= 0);

  const editarProduto = async (dadosAtualizados) => {
    await persistTabelaCadastro(
      "produtos",
      cadastros.produtos.map((p) => (p.id === dadosAtualizados.id ? dadosAtualizados : p))
    );
    setEditandoProdutoId(null);
    if (showToast) showToast("Produto atualizado");
  };

  const excluirProduto = async (produto) => {
    const confirmado = window.confirm(
      `Excluir "${produto.nome}"?\n\nIsso não apaga compras/vendas já registradas com esse produto — só remove ele da lista de cadastro.`
    );
    if (!confirmado) return;
    await persistTabelaCadastro("produtos", cadastros.produtos.filter((p) => p.id !== produto.id));
    if (showToast) showToast("Produto excluído");
  };

  return (
    <div>
      <div className="grid grid-cols-2 gap-2 mb-4">
        {[
          { id: "estoque", label: "Estoque", icon: Package },
          { id: "perdas", label: "Perdas", icon: AlertTriangle },
        ].map((v) => (
          <button
            key={v.id}
            onClick={() => setView(v.id)}
            className="flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-bold"
            style={{
              background: view === v.id ? C.green700 : C.cardAlt,
              color: view === v.id ? "#fff" : C.ink,
              border: `1px solid ${view === v.id ? C.green700 : C.line}`,
              fontFamily: displayFont,
              fontWeight: 800,
            }}
          >
            <v.icon size={16} />
            {v.label}
          </button>
        ))}
      </div>

      {view === "estoque" && (
        <div>
          <div className="relative mb-4">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: C.inkSoft }}
            />
            <TextInput
              placeholder="Buscar produto..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              style={{ paddingLeft: 34 }}
            />
          </div>

          {(() => {
            const CardProduto = (p) => {
              const baixo = p.saldo < p.estoqueMinimo;
              return (
                <Card key={p.id}>
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-bold text-sm">{p.nome}</div>
                      <div className="text-xs" style={{ color: C.inkSoft }}>
                        Mínimo: {p.estoqueMinimo} {p.unidade}
                      </div>
                    </div>
                    <div className="text-right">
                      <div
                        className="text-lg font-bold"
                        style={{ fontFamily: monoFont, color: p.saldo <= 0 ? C.rust : baixo ? C.rust : C.green700 }}
                      >
                        {p.saldo}
                      </div>
                      <Badge tone={p.saldo <= 0 || baixo ? "danger" : "ok"}>
                        {p.saldo <= 0 ? "sem estoque" : baixo ? "abaixo do mínimo" : "ok"}
                      </Badge>
                    </div>
                  </div>
                  <div
                    className="flex justify-between text-xs mt-2 pt-2 border-t"
                    style={{ color: C.inkSoft, borderColor: C.line }}
                  >
                    <span>Entradas: {p.entradas}</span>
                    <span>Saídas: {p.saidas}</span>
                    <span>Perdas: {p.perdas || 0}</span>
                    <span>Custo méd.: {fmtMoney(p.custoMedio)}</span>
                  </div>
                  {editandoProdutoId === p.id ? (
                    <EditarProduto
                      produto={p}
                      onSalvar={editarProduto}
                      onCancelar={() => setEditandoProdutoId(null)}
                    />
                  ) : (
                    <div className="flex gap-3 mt-2">
                      <button
                        onClick={() => setEditandoProdutoId(p.id)}
                        className="text-xs font-bold"
                        style={{ color: C.amber500 }}
                      >
                        ✏️ Editar
                      </button>
                      <button
                        onClick={() => excluirProduto(p)}
                        className="text-xs font-bold"
                        style={{ color: C.rust }}
                      >
                        🗑️ Excluir
                      </button>
                    </div>
                  )}
                </Card>
              );
            };

            return (
              <>
                {positivos.length === 0 ? (
                  <Card>
                    <p className="text-sm" style={{ color: C.inkSoft }}>
                      Nenhum produto com saldo positivo agora — isso é normal se as compras
                      são feitas direto pra cliente (só compra "Para Estoque" conta aqui).
                      Veja a lista completa logo abaixo.
                    </p>
                  </Card>
                ) : (
                  <div className="flex flex-col gap-2 mb-3">
                    {positivos.map(CardProduto)}
                  </div>
                )}

                <ListaCascata
                  titulo="Zerados / Negativos"
                  icon={AlertTriangle}
                  count={zeradosOuNegativos.length}
                  aberto={zeradosAbertos || q.trim() !== "" || positivos.length === 0}
                  onToggle={() => setZeradosAbertos((v) => !v)}
                  vazio="Nenhum produto cadastrado ainda."
                >
                  {zeradosOuNegativos.map(CardProduto)}
                </ListaCascata>
              </>
            );
          })()}
        </div>
      )}

      {view === "perdas" && (
        <PerdasTab
          cadastros={cadastros}
          transacoes={transacoes}
          persistTransacoes={persistTransacoes}
          showToast={showToast}
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Perdas — lançamento de perda diária por produto                        */
/* ---------------------------------------------------------------------- */
function PerdasTab({ cadastros, transacoes, persistTransacoes, showToast }) {
  const [aberto, setAberto] = useState(false);
  const [produto, setProduto] = useState(cadastros.produtos[0]?.nome || "");
  const [quantidade, setQuantidade] = useState("");
  const [motivo, setMotivo] = useState(MOTIVOS_PERDA[0]);
  const [salvando, setSalvando] = useState(false);
  const [produtorId, setProdutorId] = useState("");
  const [compraId, setCompraId] = useState("");

  const perdas = transacoes.perdas || [];
  const hoje = todayISO();
  const perdasHoje = perdas.filter((p) => p.data === hoje);
  const totalHojeRS = perdasHoje.reduce((s, p) => s + Number(p.valorPerdido), 0);
  const totalGeralRS = perdas.reduce((s, p) => s + Number(p.valorPerdido), 0);

  const custoDoProduto = (nome) =>
    cadastros.produtos.find((p) => p.nome === nome)?.custoMedio || 0;

  // Compras do produtor escolhido, do mesmo produto, com caixas ainda não descontadas
  const comprasDoProdutor = produtorId
    ? (transacoes.compras || [])
        .filter((c) => c.produtorId === produtorId && c.produto === produto && !c.cancelada)
        .map((c) => {
          const jaPerdido = perdas
            .filter((p) => p.compraId === c.id)
            .reduce((s, p) => s + Number(p.quantidade || 0), 0);
          return { ...c, disponivel: Number(c.quantidade) - jaPerdido, precoUnit: Number(c.valorUnit) || 0 };
        })
        .filter((c) => c.disponivel > 0)
        .sort((a, b) => String(b.data).localeCompare(String(a.data)))
    : [];
  const compraEscolhida = comprasDoProdutor.find((c) => c.id === compraId) || comprasDoProdutor[0] || null;

  const valorEstimado = produtorId && compraEscolhida
    ? (Number(quantidade) || 0) * compraEscolhida.precoUnit
    : (Number(quantidade) || 0) * custoDoProduto(produto);

  const resumoPorProduto = useMemo(() => {
    const map = {};
    perdas.forEach((p) => {
      if (!map[p.produto]) map[p.produto] = { produto: p.produto, quantidade: 0, valor: 0 };
      map[p.produto].quantidade += Number(p.quantidade);
      map[p.produto].valor += Number(p.valorPerdido);
    });
    return Object.values(map).sort((a, b) => b.valor - a.valor);
  }, [perdas]);

  const salvar = async () => {
    if (salvando) return; // trava contra duplo clique enquanto ainda está salvando
    if (!produto || !quantidade) return;
    if (produtorId && !compraEscolhida) {
      showToast && showToast("Esse produtor não tem compra disponível deste produto");
      return;
    }
    if (produtorId && Number(quantidade) > compraEscolhida.disponivel + 0.0001) {
      showToast && showToast(`A compra escolhida só tem ${Number(compraEscolhida.disponivel.toFixed(3))} disponíveis`);
      return;
    }
    setSalvando(true);
    const nova = {
      id: uid(),
      data: todayISO(),
      produto,
      quantidade: Number(quantidade),
      motivo,
      valorPerdido: valorEstimado,
      produtorId: produtorId || null,
      compraId: produtorId && compraEscolhida ? compraEscolhida.id : null,
      precoCompra: produtorId && compraEscolhida ? compraEscolhida.precoUnit : 0,
    };
    await persistTransacoes({ ...transacoes, perdas: [nova, ...perdas] });
    setQuantidade("");
    setAberto(false);
    setSalvando(false);
    showToast("Perda registrada");
  };

  return (
    <div>
      <div className="grid grid-cols-2 gap-3 mb-4">
        <CrateTag label="Perda Hoje" value={fmtMoney(totalHojeRS)} tone="rust" icon={TrendingDown} />
        <CrateTag label="Perda Total" value={fmtMoney(totalGeralRS)} tone="rust" icon={TrendingDown} />
      </div>

      {!aberto ? (
        <button
          onClick={() => setAberto(true)}
          className="w-full flex items-center justify-center gap-2 rounded-lg py-2.5 font-bold text-sm mb-4"
          style={{
            background: C.amber500,
            color: C.green900,
            fontFamily: displayFont,
            fontWeight: 800,
          }}
        >
          <PlusCircle size={16} />
          Registrar Perda
        </button>
      ) : (
        <Card className="mb-4">
          <Field label="Produto">
            <Select value={produto} onChange={(e) => setProduto(e.target.value)}>
              {[...cadastros.produtos].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR")).map((p) => (
                <option key={p.id} value={p.nome}>
                  {p.nome}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Descontar de qual produtor? (opcional)">
            <Select value={produtorId} onChange={(e) => { setProdutorId(e.target.value); setCompraId(""); }}>
              <option value="">— não descontar de ninguém —</option>
              {[...cadastros.produtores].sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR")).map((pr) => (
                <option key={pr.id} value={pr.id}>{pr.nome}</option>
              ))}
            </Select>
          </Field>
          {produtorId && (
            <Field label="Compra da qual sai a perda">
              {comprasDoProdutor.length === 0 ? (
                <div className="text-xs font-bold" style={{ color: C.rust }}>Esse produtor não tem compra disponível deste produto.</div>
              ) : (
                <Select value={compraEscolhida?.id || ""} onChange={(e) => setCompraId(e.target.value)}>
                  {comprasDoProdutor.map((c) => (
                    <option key={c.id} value={c.id}>
                      {fmtDate(c.data)} · {Number(c.disponivel.toFixed(3))} disponíveis · {fmtMoney(c.precoUnit)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quantidade Perdida">
              <TextInput
                type="number"
                inputMode="decimal"
                min="0"
                value={quantidade}
                onChange={(e) => setQuantidade(e.target.value)}
                placeholder="0"
                autoFocus
              />
            </Field>
            <Field label="Motivo">
              <Select value={motivo} onChange={(e) => setMotivo(e.target.value)}>
                {MOTIVOS_PERDA.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="text-sm font-bold mb-3" style={{ color: C.rust }}>
            Valor perdido (estimado):{" "}
            <span style={{ fontFamily: monoFont }}>{fmtMoney(valorEstimado)}</span>
          </div>
          <div className="flex gap-2">
            <PrimaryButton onClick={salvar} icon={AlertTriangle} disabled={salvando || !produto || !quantidade || Number(quantidade) <= 0}>
              {salvando ? "Salvando…" : "Salvar Perda"}
            </PrimaryButton>
          </div>
          <button
            onClick={() => setAberto(false)}
            className="w-full text-center text-xs font-bold mt-3"
            style={{ color: C.inkSoft }}
          >
            Cancelar
          </button>
        </Card>
      )}

      <SectionTitle icon={AlertTriangle}>Perdas de hoje</SectionTitle>
      {perdasHoje.length === 0 ? (
        <Card>
          <p className="text-sm" style={{ color: C.inkSoft }}>
            Nenhuma perda registrada hoje.
          </p>
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {perdasHoje.map((p) => (
            <Card key={p.id} className="flex items-center justify-between">
              <div>
                <div className="font-bold text-sm">{p.produto}</div>
                <div className="text-xs" style={{ color: C.inkSoft }}>
                  {p.quantidade} {unidadeDoProduto(p.produto, cadastros.produtos)} · {p.motivo}
                </div>
              </div>
              <div className="text-sm font-bold" style={{ fontFamily: monoFont, color: C.rust }}>
                {fmtMoney(p.valorPerdido)}
              </div>
            </Card>
          ))}
        </div>
      )}

      <SectionTitle icon={Package}>Perda total por produto</SectionTitle>
      {resumoPorProduto.length === 0 ? (
        <Card>
          <p className="text-sm" style={{ color: C.inkSoft }}>
            Nenhuma perda registrada ainda.
          </p>
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {resumoPorProduto.map((r) => (
            <Card key={r.produto} className="flex items-center justify-between">
              <div>
                <div className="font-bold text-sm">{r.produto}</div>
                <div className="text-xs" style={{ color: C.inkSoft }}>
                  {r.quantidade} {unidadeDoProduto(r.produto, cadastros.produtos)} perdidas no total
                </div>
              </div>
              <div className="text-sm font-bold" style={{ fontFamily: monoFont, color: C.rust }}>
                {fmtMoney(r.valor)}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Gerenciar Acesso — lista de Compradores/Vendedores autorizados         */
/* ---------------------------------------------------------------------- */
function DiagnosticoPlanilha({ cadastros, persistCadastros, persistTabelaCadastro, transacoes, persistTransacoes, persistTabelaTransacao, sessaoEmpresa }) {
  const [rodando, setRodando] = useState(false);
  const [resultado, setResultado] = useState(null);

  const rodarTesteGenerico = async ({ tipo, campo, montarValor }) => {
    setRodando(true);
    setResultado(null);
    const linhas = [];
    const marcador = "DIAG_" + Date.now();
    const token = sessaoEmpresa?.accessToken;

    if (!token) {
      setResultado("ERRO: sem sessão de empresa ativa (accessToken vazio). Faça login novamente antes de testar.");
      setRodando(false);
      return;
    }

    try {
      linhas.push(`1) Enviando gravação de teste em "${tipo}.${campo}" (Supabase)...`);
      const resPost = await fetch("/api/dados-empresa", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          type: tipo,
          data: montarValor(marcador),
        }),
      });
      const jsonPost = await resPost.json().catch(() => null);
      linhas.push(`   Status HTTP: ${resPost.status}`);
      linhas.push(`   Resposta: ${JSON.stringify(jsonPost)}`);

      linhas.push("");
      linhas.push("2) Lendo de volta pra conferir se gravou...");
      const resGet = await fetch("/api/dados-empresa", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const jsonGet = await resGet.json().catch(() => null);
      const bloco = tipo === "cadastros" ? jsonGet?.cadastros : jsonGet?.transacoes;
      const achou = bloco?.[campo]?.some((p) => p.id === marcador);
      linhas.push(`   Status HTTP: ${resGet.status}`);
      linhas.push(`   Marcador de teste encontrado na leitura? ${achou ? "SIM ✅" : "NÃO ❌"}`);

      if (achou) {
        linhas.push("");
        linhas.push(`Tudo funcionando! A gravação em "${tipo}.${campo}" chegou no banco (Supabase).`);
      } else {
        linhas.push("");
        linhas.push(
          `A gravação em "${tipo}.${campo}" NÃO chegou no banco. Provável causa: falta coluna mapeada em "pages/api/dados-empresa.js" (funções paraLinha/paraObjeto) pra esse campo, ou a tabela/coluna não existe no Supabase ainda.`
        );
      }
    } catch (e) {
      linhas.push(`ERRO durante o teste: ${(e && e.message) || String(e)}`);
    }

    // Reverte o registro de teste depois de conferir, pra não sujar o cadastro real
    // com marcadores "DIAG_...". Roda por baixo, sem travar a leitura do resultado.
    try {
      if (tipo === "cadastros") {
        await persistTabelaCadastro(campo, (cadastros[campo] || []).filter((r) => (typeof r === "string" ? r : r.id) !== marcador));
      } else {
        await persistTabelaTransacao(campo, (transacoes[campo] || []).filter((r) => (typeof r === "string" ? r : r.id) !== marcador));
      }
    } catch (e) {
      linhas.push(`(aviso: não consegui limpar o registro de teste automaticamente — ${(e && e.message) || String(e)})`);
    }

    setResultado(linhas.join("\n"));
    setRodando(false);
  };

  const testarProdutos = () =>
    rodarTesteGenerico({
      tipo: "cadastros",
      campo: "produtos",
      montarValor: (marcador) => ({
        ...cadastros,
        produtos: [...cadastros.produtos, { id: marcador, nome: marcador }],
      }),
    });

  const testarEquipe = () =>
    rodarTesteGenerico({
      tipo: "cadastros",
      campo: "compradoresVendedores",
      montarValor: (marcador) => ({
        ...cadastros,
        compradoresVendedores: [
          ...normalizarEquipe(cadastros.compradoresVendedores),
          { id: marcador, nome: marcador, funcao: "conferente", clientesIds: [] },
        ],
      }),
    });

  const testarPagamentos = () =>
    rodarTesteGenerico({
      tipo: "transacoes",
      campo: "pagamentos",
      montarValor: (marcador) => ({
        ...transacoes,
        pagamentos: [
          ...transacoes.pagamentos,
          { id: marcador, data: todayISO(), produtorId: "DIAG", valor: 1, tipo: "pagamento", formaPagamento: "PIX", obs: "" },
        ],
      }),
    });

  return (
    <div>
      <p className="text-xs mb-3" style={{ color: C.inkSoft }}>
        Testa se o app consegue escrever e reler do banco (Supabase) — usa o mesmo
        backend real das compras/vendas, e apaga o registro de teste no final.
      </p>
      <button
        onClick={testarProdutos}
        disabled={rodando}
        className="w-full flex items-center justify-center gap-2 rounded-lg py-2.5 font-bold text-sm mb-2"
        style={{ background: C.amber500, color: C.green900, fontFamily: displayFont, fontWeight: 800 }}
      >
        {rodando ? "Testando…" : "Testar Gravação de Produtos"}
      </button>
      <button
        onClick={testarEquipe}
        disabled={rodando}
        className="w-full flex items-center justify-center gap-2 rounded-lg py-2.5 font-bold text-sm mb-2"
        style={{ background: C.blue600, color: "#fff", fontFamily: displayFont, fontWeight: 800 }}
      >
        {rodando ? "Testando…" : "Testar Gravação de Equipe (conferente/cargueiro)"}
      </button>
      <button
        onClick={testarPagamentos}
        disabled={rodando}
        className="w-full flex items-center justify-center gap-2 rounded-lg py-2.5 font-bold text-sm mb-3"
        style={{ background: C.rust, color: "#fff", fontFamily: displayFont, fontWeight: 800 }}
      >
        {rodando ? "Testando…" : "Testar Gravação de Pagamentos"}
      </button>
      {resultado && (
        <Card>
          <pre
            className="text-xs whitespace-pre-wrap"
            style={{ fontFamily: monoFont, color: C.ink }}
          >
            {resultado}
          </pre>
        </Card>
      )}
    </div>
  );
}

function GerenciarAcessoView({ cadastros, persistCadastros, persistTabelaCadastro, transacoes, persistTransacoes, persistTabelaTransacao, showToast, sessaoEmpresa, sairDaEmpresa }) {
  const [novoNome, setNovoNome] = useState("");
  const [novaFuncao, setNovaFuncao] = useState("gestor");
  const [novasEmpresas, setNovasEmpresas] = useState([]);
  const [abaAtiva, setAbaAtiva] = useState("acesso");
  const [editandoId, setEditandoId] = useState(null);
  const [empresasEmEdicao, setEmpresasEmEdicao] = useState([]);
  const equipe = normalizarEquipe(cadastros.compradoresVendedores);

  const rotuloFuncao = { gestor: "Comprador/Vendedor", conferente: "Conferente", entregador: "Entregador", distribuidor: "Distribuidor" };
  const nomeEmpresa = (clienteId) => cadastros.clientes.find((c) => c.id === clienteId)?.nome || "";
  const clientesOrdenados = [...cadastros.clientes].sort((a, b) =>
    (a.nome || "").localeCompare(b.nome || "", "pt-BR")
  );

  const toggleEmpresa = (lista, setLista, clienteId) => {
    setLista(lista.includes(clienteId) ? lista.filter((id) => id !== clienteId) : [...lista, clienteId]);
  };

  const adicionar = async () => {
    const nome = novoNome.trim().toUpperCase();
    if (!nome) return;
    const jaExiste = equipe.some(
      (e) => e.nome.trim().toLowerCase() === nome.toLowerCase() && e.funcao === novaFuncao
    );
    if (jaExiste) {
      showToast("Essa pessoa já está cadastrada nessa função");
      return;
    }
    const novo = {
      id: uid(),
      nome,
      funcao: novaFuncao,
      clientesIds: novaFuncao === "gestor" ? [] : novasEmpresas,
    };
    await persistTabelaCadastro("compradoresVendedores", [...equipe, novo]);
    setNovoNome("");
    setNovasEmpresas([]);
    showToast("Adicionado à equipe");
  };

  const remover = async (id) => {
    await persistTabelaCadastro("compradoresVendedores", equipe.filter((e) => e.id !== id));
    showToast("Removido da equipe");
  };

  const iniciarEdicao = (e) => {
    setEditandoId(e.id);
    setEmpresasEmEdicao(e.clientesIds || []);
  };

  const salvarEdicao = async (id) => {
    await persistTabelaCadastro(
      "compradoresVendedores",
      equipe.map((e) => (e.id === id ? { ...e, clientesIds: empresasEmEdicao } : e))
    );
    setEditandoId(null);
    showToast("Empresas atualizadas");
  };

  return (
    <div>
      {sessaoEmpresa?.empresa && (
        <Card className="mb-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs uppercase font-bold" style={{ color: C.inkSoft }}>Empresa Logada</div>
              <div className="font-bold text-sm">{sessaoEmpresa.empresa.nomeEmpresa}</div>
              <div className="text-xs mt-0.5" style={{ color: C.inkSoft }}>
                Código: {sessaoEmpresa.empresa.codigoAcesso}
                {sessaoEmpresa.empresa.ehPago
                  ? " · Plano pago"
                  : ` · ${sessaoEmpresa.empresa.diasRestantesTeste} dia(s) de teste restantes`}
              </div>
            </div>
            <button
              onClick={() => {
                if (window.confirm("Sair da empresa? Você vai precisar do código de acesso e senha pra entrar de novo.")) {
                  sairDaEmpresa();
                }
              }}
              className="text-xs font-bold px-3 py-2 rounded-lg flex-shrink-0"
              style={{ color: C.rust, border: `1px solid ${C.rust}` }}
            >
              Sair
            </button>
          </div>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-2 mb-4">
        {[
          { id: "acesso", label: "Acesso", icon: Shield },
          { id: "diagnostico", label: "Diagnóstico", icon: AlertTriangle },
        ].map((v) => (
          <button
            key={v.id}
            onClick={() => setAbaAtiva(v.id)}
            className="flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-bold"
            style={{
              background: abaAtiva === v.id ? C.green700 : C.cardAlt,
              color: abaAtiva === v.id ? "#fff" : C.ink,
              border: `1px solid ${abaAtiva === v.id ? C.green700 : C.line}`,
              fontFamily: displayFont,
              fontWeight: 800,
            }}
          >
            <v.icon size={16} />
            {v.label}
          </button>
        ))}
      </div>

      {abaAtiva === "diagnostico" && (
        <DiagnosticoPlanilha
          cadastros={cadastros}
          persistCadastros={persistCadastros}
          persistTabelaCadastro={persistTabelaCadastro}
          transacoes={transacoes}
          persistTransacoes={persistTransacoes}
          persistTabelaTransacao={persistTabelaTransacao}
          sessaoEmpresa={sessaoEmpresa}
        />
      )}

      {abaAtiva === "acesso" && (
        <>
          <p className="text-xs mb-3" style={{ color: C.inkSoft }}>
            Cadastre aqui todo mundo que usa o app: Comprador/Vendedor (acesso
            completo), Conferente, Entregador e Distribuidor. Comprador/Vendedor
            e Distribuidor precisam estar na lista pra conseguir entrar —
            Conferente e Entregador digitam o nome livremente, mas cadastrar
            eles aqui já vincula as empresas que atendem (pode marcar mais de
            uma), pra não precisar escolher toda vez na compra. Pro
            Distribuidor, marque a empresa (cliente) dele — é só o que ele vai
            ver, e sem poder editar nada.
          </p>
          <Card className="mb-3">
            <Field label="Nome">
              <TextInput
                placeholder="Ex: Leandro"
                value={novoNome}
                onChange={(e) => setNovoNome(e.target.value)}
              />
            </Field>
            <Field label="Função">
              <Select value={novaFuncao} onChange={(e) => { setNovaFuncao(e.target.value); setNovasEmpresas([]); }}>
                <option value="gestor">Comprador</option>
                <option value="vendedor">Vendedor</option>
                <option value="conferente">Conferente</option>
                <option value="entregador">Entregador</option>
                <option value="distribuidor">Distribuidor</option>
              </Select>
            </Field>
            {(novaFuncao === "conferente" || novaFuncao === "entregador" || novaFuncao === "distribuidor") && (
              <Field label={novaFuncao === "distribuidor" ? "Empresa dele (o que ele vai ver)" : "Empresas que atende (marque quantas precisar)"}>
                <div className="flex flex-col gap-1.5 rounded-lg p-2" style={{ background: C.cardAlt, border: `1px solid ${C.line}`, maxHeight: 200, overflowY: "auto" }}>
                  {clientesOrdenados.length === 0 ? (
                    <span className="text-xs" style={{ color: C.inkSoft }}>Nenhum cliente cadastrado ainda.</span>
                  ) : (
                    clientesOrdenados.map((c) => (
                      <label key={c.id} className="flex items-center gap-2" style={{ cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={novasEmpresas.includes(c.id)}
                          onChange={() => toggleEmpresa(novasEmpresas, setNovasEmpresas, c.id)}
                        />
                        <span className="text-sm" style={{ color: C.ink }}>{c.nome}</span>
                      </label>
                    ))
                  )}
                </div>
                <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
                  {novaFuncao === "distribuidor"
                    ? "Sem marcar uma empresa, o Distribuidor entra mas não vê nada — marque a empresa (cliente) que ele representa."
                    : "Se não marcar nenhuma, esse conferente não aparece pré-selecionado — dá pra escolher ele manualmente em qualquer compra mesmo assim."}
                </div>
              </Field>
            )}
            <button
              className="w-full px-3 py-2.5 rounded-lg font-bold text-sm mt-1"
              style={{ background: C.amber500, color: C.green900 }}
              onClick={adicionar}
            >
              + Adicionar à Equipe
            </button>
          </Card>

          {equipe.length === 0 ? (
            <Card>
              <p className="text-sm" style={{ color: C.inkSoft }}>
                Ninguém cadastrado ainda — o próximo que entrar como
                Comprador/Vendedor vira o primeiro autorizado automaticamente.
              </p>
            </Card>
          ) : (
            <div className="flex flex-col gap-2">
              {equipe.map((e) => (
                <Card key={e.id}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Users size={16} style={{ color: C.green700 }} />
                      <div>
                        <span className="font-bold text-sm">{e.nome}</span>
                        <div className="text-xs" style={{ color: C.inkSoft }}>
                          {rotuloFuncao[e.funcao] || e.funcao}
                          {e.clientesIds && e.clientesIds.length > 0
                            ? ` · ${e.clientesIds.map(nomeEmpresa).filter(Boolean).join(", ")}`
                            : ""}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0">
                      {(e.funcao === "conferente" || e.funcao === "entregador" || e.funcao === "distribuidor") && (
                        <button
                          onClick={() => (editandoId === e.id ? setEditandoId(null) : iniciarEdicao(e))}
                          className="text-xs font-bold"
                          style={{ color: C.amber500 }}
                        >
                          {editandoId === e.id ? "Fechar" : "✏️ Empresas"}
                        </button>
                      )}
                      <button onClick={() => remover(e.id)} style={{ color: C.rust }}>
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                  {editandoId === e.id && (
                    <div className="mt-3 pt-3 border-t" style={{ borderColor: C.line }}>
                      <div className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: C.inkSoft }}>
                        Empresas que {e.nome} atende
                      </div>
                      <div className="flex flex-col gap-1.5 rounded-lg p-2 mb-2" style={{ background: C.cardAlt, border: `1px solid ${C.line}`, maxHeight: 200, overflowY: "auto" }}>
                        {clientesOrdenados.map((c) => (
                          <label key={c.id} className="flex items-center gap-2" style={{ cursor: "pointer" }}>
                            <input
                              type="checkbox"
                              checked={empresasEmEdicao.includes(c.id)}
                              onChange={() => toggleEmpresa(empresasEmEdicao, setEmpresasEmEdicao, c.id)}
                            />
                            <span className="text-sm" style={{ color: C.ink }}>{c.nome}</span>
                          </label>
                        ))}
                      </div>
                      <button
                        className="w-full px-3 py-2 rounded-lg font-bold text-sm"
                        style={{ background: C.amber500, color: C.green900 }}
                        onClick={() => salvarEdicao(e.id)}
                      >
                        Salvar Empresas
                      </button>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Conta Corrente Tab                                                     */
/* ---------------------------------------------------------------------- */
/* ---------------------------------------------------------------------- */
/* Edição de cadastro existente — Cliente e Produtor                      */
/* ---------------------------------------------------------------------- */
function EditarCliente({ cliente, onSalvar, onCancelar }) {
  const [nome, setNome] = useState(cliente.nome || "");
  const [cidade, setCidade] = useState(cliente.cidade || "");
  const [limiteCredito, setLimiteCredito] = useState(String(cliente.limiteCredito || ""));
  const [pagamento, setPagamento] = useState(cliente.pagamento || "BOLETO");
  const [temDescontoFundoRural, setTemDescontoFundoRural] = useState(!!cliente.temDescontoFundoRural);

  return (
    <div className="mt-2 rounded-lg p-3" style={{ background: C.cardAlt, border: `1px solid ${C.line}` }} onClick={(e) => e.stopPropagation()}>
      <div className="text-xs font-bold mb-2 uppercase tracking-wide" style={{ color: C.amber500 }}>
        Editando Cliente
      </div>
      <Field label="Nome do cliente">
        <TextInput value={nome} onChange={(e) => setNome(e.target.value)} autoFocus />
      </Field>
      <Field label="Cidade">
        <TextInput value={cidade} onChange={(e) => setCidade(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Limite de Crédito (R$)">
          <TextInput
            type="number"
            inputMode="decimal"
            value={limiteCredito}
            onChange={(e) => setLimiteCredito(e.target.value)}
          />
        </Field>
        <Field label="Forma de Pagamento">
          <Select value={pagamento} onChange={(e) => setPagamento(e.target.value)}>
            <option value="BOLETO">Boleto</option>
            <option value="PIX">PIX</option>
            <option value="DINHEIRO">Dinheiro</option>
            <option value="OUTRO">Outro</option>
          </Select>
        </Field>
      </div>
      <div className="mb-3 p-2 rounded" style={{ background: C.amberSoft }}>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={temDescontoFundoRural}
            onChange={(e) => setTemDescontoFundoRural(e.target.checked)}
          />
          <span style={{ color: C.ink, fontSize: "14px" }}>📋 Aplica Desconto Fundo Rural (1.63%)?</span>
        </label>
      </div>
      <div className="flex gap-2 mt-1">
        <button
          className="flex-1 px-3 py-2.5 rounded-lg font-bold text-sm"
          style={{ background: C.amber500, color: C.green900 }}
          onClick={() => {
            if (!nome.trim()) return;
            onSalvar({
              id: cliente.id,
              codigo: cliente.codigo,
              nome: nome.trim().toUpperCase(),
              cidade: cidade.trim().toUpperCase(),
              limiteCredito: Number(limiteCredito) || 0,
              pagamento,
              temDescontoFundoRural,
            });
          }}
        >
          Salvar Alterações
        </button>
        <button className="px-3 rounded-lg" style={{ color: C.inkSoft }} onClick={onCancelar}>
          <X size={18} />
        </button>
      </div>
    </div>
  );
}

function EditarProduto({ produto, onSalvar, onCancelar }) {
  const [nome, setNome] = useState(produto.nome || "");
  const [unidade, setUnidade] = useState(produto.unidade || "CX");
  const [custoMedio, setCustoMedio] = useState(String(produto.custoMedio || ""));
  const [precoVenda, setPrecoVenda] = useState(String(produto.precoVenda || ""));
  const [estoqueMinimo, setEstoqueMinimo] = useState(String(produto.estoqueMinimo || ""));

  return (
    <Card style={{ marginTop: 8 }} onClick={(e) => e.stopPropagation()}>
      <div className="text-xs font-bold mb-2 uppercase tracking-wide" style={{ color: C.amber500 }}>
        Editando Produto
      </div>
      <Field label="Nome do produto">
        <TextInput value={nome} onChange={(e) => setNome(e.target.value)} autoFocus />
      </Field>
      <Field label="Como é vendido/comprado?">
        <Select value={unidade} onChange={(e) => setUnidade(e.target.value)}>
          <option value="CX">Caixa (CX)</option>
          <option value="KG">Quilo (KG)</option>
          <option value="UN">Unidade (UN)</option>
        </Select>
        {unidade !== "CX" && (
          <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
            Na hora de registrar cada compra/venda desse produto, vai pedir também quantas caixas deu.
          </div>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Custo Médio (R$)">
          <TextInput type="number" inputMode="decimal" value={custoMedio} onChange={(e) => setCustoMedio(e.target.value)} />
        </Field>
        <Field label="Preço de Venda (R$)">
          <TextInput type="number" inputMode="decimal" value={precoVenda} onChange={(e) => setPrecoVenda(e.target.value)} />
        </Field>
      </div>
      <Field label="Estoque Mínimo">
        <TextInput type="number" inputMode="decimal" value={estoqueMinimo} onChange={(e) => setEstoqueMinimo(e.target.value)} />
      </Field>
      <div className="flex gap-2 mt-2">
        <button
          className="flex-1 px-3 py-2.5 rounded-lg font-bold text-sm"
          style={{ background: C.amber500, color: C.green900 }}
          onClick={() => {
            if (!nome.trim()) return;
            onSalvar({
              id: produto.id,
              codigo: produto.codigo,
              nome: nome.trim().toUpperCase(),
              unidade,
              custoMedio: Number(custoMedio) || 0,
              precoVenda: Number(precoVenda) || 0,
              estoqueMinimo: Number(estoqueMinimo) || 0,
            });
          }}
        >
          Salvar Alterações
        </button>
        <button onClick={onCancelar} style={{ color: C.inkSoft }}>
          <X size={18} />
        </button>
      </div>
    </Card>
  );
}

function EditarProdutor({ produtor, onSalvar, onCancelar }) {
  const [nome, setNome] = useState(produtor.nome || "");
  const [cidade, setCidade] = useState(produtor.cidade || "");
  const [telefone, setTelefone] = useState(produtor.telefone || "");
  const [temCNPJ, setTemCNPJ] = useState(!!produtor.temCNPJ);
  const [temDescontoFundoRural, setTemDescontoFundoRural] = useState(!!produtor.temDescontoFundoRural);
  const [pagamento, setPagamento] = useState(produtor.pagamento || "DINHEIRO");
  const [chavePix, setChavePix] = useState(produtor.chavePix || "");
  const [comissaoPercentual, setComissaoPercentual] = useState(
    produtor.comissaoPercentual != null ? String(produtor.comissaoPercentual) : ""
  );

  return (
    <Card style={{ marginTop: 8 }} onClick={(e) => e.stopPropagation()}>
      <div className="text-xs font-bold mb-2 uppercase tracking-wide" style={{ color: C.amber500 }}>
        Editando Produtor
      </div>
      <div className="grid grid-cols-1 gap-3">
        <Field label="Nome do Produtor">
          <TextInput value={nome} onChange={(e) => setNome(e.target.value)} autoFocus />
        </Field>
        <Field label="Cidade">
          <TextInput value={cidade} onChange={(e) => setCidade(e.target.value)} />
        </Field>
        <Field label="Telefone">
          <TextInput value={telefone} onChange={(e) => setTelefone(e.target.value)} />
        </Field>
        <div>
          <label className="flex items-center gap-2" style={{ cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={temCNPJ}
              onChange={(e) => setTemCNPJ(e.target.checked)}
              style={{ width: "16px", height: "16px", cursor: "pointer" }}
            />
            <span className="text-sm" style={{ color: C.ink }}>
              Tem CNPJ
            </span>
          </label>
        </div>
        <div>
          <label className="flex items-center gap-2" style={{ cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={temDescontoFundoRural}
              onChange={(e) => setTemDescontoFundoRural(e.target.checked)}
              style={{ width: "16px", height: "16px", cursor: "pointer" }}
            />
            <span className="text-sm" style={{ color: C.ink }}>
              Desconto Fundo Rural (1.63%)
            </span>
          </label>
        </div>
        <Field label="Forma de Pagamento">
          <Select value={pagamento} onChange={(e) => setPagamento(e.target.value)}>
            <option value="BOLETO">Boleto</option>
            <option value="PIX">PIX</option>
            <option value="DINHEIRO">Dinheiro</option>
            <option value="COMISSAO">Comissão</option>
          </Select>
          {pagamento === "COMISSAO" && (
            <div className="text-xs mt-1" style={{ color: C.inkSoft }}>
              Compra deste produtor entra sem valor (só quantidade) — comissão calculada em cima do vendido.
            </div>
          )}
        </Field>
        {pagamento === "COMISSAO" && (
          <Field label="Comissão (%)">
            <TextInput
              type="number"
              inputMode="decimal"
              min="0"
              max="100"
              value={comissaoPercentual}
              onChange={(e) => setComissaoPercentual(e.target.value)}
              placeholder="Ex: 20"
            />
          </Field>
        )}
        {pagamento !== "BOLETO" && (
          <Field label="Chave Pix">
            <TextInput
              value={chavePix}
              onChange={(e) => setChavePix(e.target.value)}
              placeholder="CPF, CNPJ, e-mail, telefone ou chave aleatória"
            />
          </Field>
        )}
      </div>
      <div className="flex gap-2 mt-4">
        <button
          className="flex-1 px-3 py-2.5 rounded-lg font-bold text-sm"
          style={{ background: C.amber500, color: C.green900 }}
          onClick={() => {
            if (!nome.trim()) return;
            onSalvar({
              id: produtor.id,
              codigo: produtor.codigo,
              nome: nome.trim().toUpperCase(),
              cidade: cidade.trim().toUpperCase(),
              telefone: telefone.trim(),
              temCNPJ,
              temDescontoFundoRural,
              pagamento,
              chavePix: chavePix.trim(),
              comissaoPercentual: Number(comissaoPercentual) || 0,
            });
          }}
        >
          Salvar Alterações
        </button>
        <button onClick={onCancelar} style={{ color: C.inkSoft }}>
          <X size={18} />
        </button>
      </div>
    </Card>
  );
}

function ContaCorrenteTab({ contaClientes, contaProdutores, comissoesProdutores, transacoes, cadastros, persistCadastros, persistTabelaCadastro, persistTransacoes, persistTabelaTransacao, showToast, setRecibo, sessaoEmpresa, sairDaEmpresa }) {
  const [view, setView] = useState("clientes");
  const [expanded, setExpanded] = useState(null);
  const [novoOpen, setNovoOpen] = useState(false);
  const [editandoClienteId, setEditandoClienteId] = useState(null);
  const [editandoProdutorId, setEditandoProdutorId] = useState(null);
  const [qClientes, setQClientes] = useState("");
  const [qProdutores, setQProdutores] = useState("");
  const [outrosClientesAbertos, setOutrosClientesAbertos] = useState(false);
  const [outrosProdutoresAbertos, setOutrosProdutoresAbertos] = useState(false);
  const [dataClientes, setDataClientes] = useState(""); // "" = qualquer dia (menos hoje)
  const [dataProdutores, setDataProdutores] = useState("");
  const hoje = todayISO();

  const clienteTeveMovimentoEm = (clienteId, data) =>
    transacoes.vendas.some((v) => v.clienteId === clienteId && v.data === data) ||
    transacoes.recebimentos.some((r) => r.clienteId === clienteId && r.data === data);
  const produtorTeveMovimentoEm = (produtorId, data) =>
    transacoes.compras.some((c) => c.produtorId === produtorId && c.data === data) ||
    transacoes.pagamentos.some((p) => p.produtorId === produtorId && p.data === data);

  // Hoje fica sempre visível na tela. O resto (outros dias) vai pra dentro
  // de uma cascata — ela só mostra quem você está procurando (por nome, na
  // busca acima) ou quem mexeu num dia específico, escolhido no campo de
  // data lá dentro. Sem escolher nada, mostra todo mundo que já mexeu em
  // algum dia que não seja hoje, pra dar pra rolar manualmente também.
  const clientesBuscados = contaClientes.filter((c) => (c.nome || "").toLowerCase().includes(qClientes.toLowerCase()));
  const clientesHoje = clientesBuscados.filter((c) => clienteTeveMovimentoEm(c.id, hoje));
  const clientesOutrosTodos = clientesBuscados.filter((c) => !clienteTeveMovimentoEm(c.id, hoje));
  const clientesOutrosExibidos = dataClientes ? clientesOutrosTodos.filter((c) => clienteTeveMovimentoEm(c.id, dataClientes)) : clientesOutrosTodos;

  const produtoresBuscados = contaProdutores.filter((p) => (p.nome || "").toLowerCase().includes(qProdutores.toLowerCase()));
  const produtoresHoje = produtoresBuscados.filter((p) => produtorTeveMovimentoEm(p.id, hoje));
  const produtoresOutrosTodos = produtoresBuscados.filter((p) => !produtorTeveMovimentoEm(p.id, hoje));
  const produtoresOutrosExibidos = dataProdutores ? produtoresOutrosTodos.filter((p) => produtorTeveMovimentoEm(p.id, dataProdutores)) : produtoresOutrosTodos;

  const addCliente = async (dados) => {
    const novo = { id: uid(), codigo: Date.now() % 100000, ...dados };
    await persistTabelaCadastro("clientes", [...cadastros.clientes, novo]);
    setNovoOpen(false);
    if (showToast) showToast("Cliente cadastrado");
  };

  // Cliente com vendas ou recebimentos registrados não pode ser excluído (protege o histórico).
  const clienteTemMovimento = (clienteId) =>
    transacoes.vendas.some((v) => v.clienteId === clienteId) ||
    transacoes.recebimentos.some((r) => r.clienteId === clienteId);

  const excluirCliente = async (cliente) => {
    if (clienteTemMovimento(cliente.id)) {
      window.alert(
        `"${cliente.nome}" tem vendas ou recebimentos registrados, então não pode ser excluído.\n\nSe for um cadastro duplicado, mantenha o outro e não exclua este.`
      );
      return;
    }
    const confirmado = window.confirm(`Excluir o cadastro de "${cliente.nome}"?`);
    if (!confirmado) return;
    await persistTabelaCadastro(
      "clientes",
      cadastros.clientes.filter((c) => c.id !== cliente.id)
    );
    if (showToast) showToast("Cliente excluído");
  };

  const editarCliente = async (dadosAtualizados) => {
    await persistTabelaCadastro(
      "clientes",
      cadastros.clientes.map((c) => (c.id === dadosAtualizados.id ? dadosAtualizados : c))
    );
    setEditandoClienteId(null);
    if (showToast) showToast("Cliente atualizado");
  };

  // Produtor com compras ou pagamentos registrados não pode ser excluído (protege o histórico).
  const produtorTemMovimento = (produtorId) =>
    transacoes.compras.some((c) => c.produtorId === produtorId) ||
    transacoes.pagamentos.some((p) => p.produtorId === produtorId);

  const excluirProdutor = async (produtor) => {
    if (produtorTemMovimento(produtor.id)) {
      window.alert(
        `"${produtor.nome}" tem compras ou pagamentos registrados, então não pode ser excluído.\n\nSe for um cadastro duplicado, mantenha o outro e não exclua este.`
      );
      return;
    }
    const confirmado = window.confirm(`Excluir o cadastro de "${produtor.nome}"?`);
    if (!confirmado) return;
    await persistTabelaCadastro(
      "produtores",
      cadastros.produtores.filter((p) => p.id !== produtor.id)
    );
    if (showToast) showToast("Produtor excluído");
  };

  const editarProdutor = async (dadosAtualizados) => {
    await persistTabelaCadastro(
      "produtores",
      cadastros.produtores.map((p) => (p.id === dadosAtualizados.id ? dadosAtualizados : p))
    );
    setEditandoProdutorId(null);
    if (showToast) showToast("Produtor atualizado");
  };

  return (
    <div>
      <div className="grid grid-cols-2 gap-2 mb-2">
        {[
          { id: "clientes", label: "Clientes", icon: ShoppingBasket },
          { id: "produtores", label: "Produtores", icon: Package },
        ].map((v) => (
          <button
            key={v.id}
            onClick={() => setView(v.id)}
            className="flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-bold"
            style={{
              background: view === v.id ? C.green700 : C.cardAlt,
              color: view === v.id ? "#fff" : C.ink,
              border: `1px solid ${view === v.id ? C.green700 : C.line}`,
              fontFamily: displayFont,
              fontWeight: 800,
            }}
          >
            <v.icon size={16} />
            {v.label}
          </button>
        ))}
      </div>
      {comissoesProdutores.length > 0 && (
        <button
          onClick={() => setView("comissoes")}
          className="w-full flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold mb-2"
          style={{
            background: view === "comissoes" ? C.green700 : C.cardAlt,
            color: view === "comissoes" ? "#fff" : C.ink,
            border: `1px solid ${view === "comissoes" ? C.green700 : C.line}`,
            fontFamily: displayFont,
            fontWeight: 800,
          }}
        >
          💰 Comissões
        </button>
      )}
      <button
        onClick={() => setView("acesso")}
        className="w-full flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold mb-4"
        style={{
          background: view === "acesso" ? C.green700 : C.cardAlt,
          color: view === "acesso" ? "#fff" : C.ink,
          border: `1px solid ${view === "acesso" ? C.green700 : C.line}`,
          fontFamily: displayFont,
          fontWeight: 800,
        }}
      >
        <Shield size={14} />
        Gerenciar Acesso (Comprador/Vendedor)
      </button>

      {view === "comissoes" && (
        <ComissoesView
          comissoesProdutores={comissoesProdutores}
          transacoes={transacoes}
          cadastros={cadastros}
          persistTabelaTransacao={persistTabelaTransacao}
          showToast={showToast}
        />
      )}

      {view === "acesso" && (
        <GerenciarAcessoView
          cadastros={cadastros}
          persistCadastros={persistCadastros}
          persistTabelaCadastro={persistTabelaCadastro}
          transacoes={transacoes}
          persistTransacoes={persistTransacoes}
          persistTabelaTransacao={persistTabelaTransacao}
          showToast={showToast}
          sessaoEmpresa={sessaoEmpresa}
          sairDaEmpresa={sairDaEmpresa}
        />
      )}

      {view === "clientes" && (
        <div className="flex flex-col gap-2">
          {!novoOpen ? (
            <button
              onClick={() => setNovoOpen(true)}
              className="flex items-center justify-center gap-2 rounded-lg py-2.5 font-bold text-sm mb-1"
              style={{
                background: C.amber500,
                color: C.green900,
                fontFamily: displayFont,
                fontWeight: 800,
              }}
            >
              <PlusCircle size={16} />
              Novo Cliente
            </button>
          ) : (
            <Card>
              <QuickAddCliente onAdd={addCliente} standalone />
              <button
                className="text-xs font-bold mt-1"
                style={{ color: C.inkSoft }}
                onClick={() => setNovoOpen(false)}
              >
                Cancelar
              </button>
            </Card>
          )}
          <TextInput
            placeholder="Buscar cliente..."
            value={qClientes}
            onChange={(e) => setQClientes(e.target.value)}
          />
          {(() => {
            const CardCliente = (c) => (
              <Card
                key={c.id}
                className="cursor-pointer"
                onClick={() => setExpanded(expanded === c.id ? null : c.id)}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-bold text-sm">{c.nome}</div>
                    <div className="text-xs" style={{ color: C.inkSoft }}>
                      Limite: {c.limiteCredito ? fmtMoney(c.limiteCredito) : "não definido"}
                    </div>
                  </div>
                  <div className="text-right flex items-center gap-1">
                    <div>
                      <div
                        className="text-lg font-bold"
                        style={{ fontFamily: monoFont, color: c.acima ? C.rust : C.green700 }}
                      >
                        {fmtMoney(c.saldo)}
                      </div>
                      <Badge tone={c.acima ? "danger" : "ok"}>
                        {c.acima ? "acima do limite" : "ok"}
                      </Badge>
                    </div>
                    <ChevronRight
                      size={16}
                      style={{
                        color: C.inkSoft,
                        transform: expanded === c.id ? "rotate(90deg)" : "none",
                      }}
                    />
                  </div>
                </div>
                {expanded === c.id && (
                  <>
                    <ExtratoCliente
                      clienteId={c.id}
                      nome={c.nome}
                      transacoes={transacoes}
                      setRecibo={setRecibo}
                      persistTabelaTransacao={persistTabelaTransacao}
                      showToast={showToast}
                    />
                    {editandoClienteId === c.id ? (
                      <EditarCliente
                        cliente={c}
                        onSalvar={editarCliente}
                        onCancelar={(e) => {
                          e?.stopPropagation?.();
                          setEditandoClienteId(null);
                        }}
                      />
                    ) : (
                      <div className="flex justify-between items-center mt-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditandoClienteId(c.id);
                          }}
                          className="text-xs font-bold"
                          style={{ color: C.amber500 }}
                        >
                          ✏️ Editar Cadastro
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            excluirCliente(c);
                          }}
                          className="text-xs font-bold"
                          style={{ color: "#B91C1C" }}
                        >
                          🗑️ Excluir
                        </button>
                      </div>
                    )}
                  </>
                )}
              </Card>
            );

            return (
              <>
                {qClientes.trim() === "" && (
                  <>
                    <SectionTitle icon={ShoppingBasket}>Hoje</SectionTitle>
                    {clientesHoje.length === 0 ? (
                      <Card>
                        <p className="text-sm" style={{ color: C.inkSoft }}>Nenhum cliente com movimento hoje.</p>
                      </Card>
                    ) : (
                      clientesHoje.map(CardCliente)
                    )}
                  </>
                )}

                <ListaCascata
                  titulo={qClientes.trim() !== "" ? "Resultado da busca" : "Outros dias"}
                  icon={Calendar}
                  count={qClientes.trim() !== "" ? clientesBuscados.length : clientesOutrosExibidos.length}
                  aberto={outrosClientesAbertos || qClientes.trim() !== ""}
                  onToggle={() => setOutrosClientesAbertos((v) => !v)}
                  vazio="Nenhum cliente encontrado."
                >
                  {qClientes.trim() === "" && (
                    <Field label="Ver um dia específico (opcional)">
                      <div className="flex gap-2">
                        <TextInput
                          type="date"
                          value={dataClientes}
                          onChange={(e) => setDataClientes(e.target.value)}
                          max={hoje}
                        />
                        {dataClientes && (
                          <button
                            onClick={() => setDataClientes("")}
                            className="px-3 rounded-lg text-xs font-bold"
                            style={{ background: C.cardAlt, color: C.inkSoft }}
                          >
                            Limpar
                          </button>
                        )}
                      </div>
                    </Field>
                  )}
                  {(qClientes.trim() !== "" ? clientesBuscados : clientesOutrosExibidos).map(CardCliente)}
                </ListaCascata>
              </>
            );
          })()}
        </div>
      )}

      {view === "produtores" && (
        <div className="flex flex-col gap-2">
          <TextInput
            placeholder="Buscar produtor..."
            value={qProdutores}
            onChange={(e) => setQProdutores(e.target.value)}
          />
          {(() => {
            const CardProdutor = (p) => (
              <Card
                key={p.id}
                className="cursor-pointer"
                onClick={() => setExpanded(expanded === p.id ? null : p.id)}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-bold text-sm">{p.nome}</div>
                    <div className="text-xs" style={{ color: C.inkSoft }}>
                      {p.cidade || "—"}
                    </div>
                  </div>
                  <div className="text-right flex items-center gap-1">
                    <div>
                      <div
                        className="text-lg font-bold"
                        style={{ fontFamily: monoFont, color: p.pendente ? C.amber600 : C.green700 }}
                      >
                        {fmtMoney(p.saldo)}
                      </div>
                      <Badge tone={p.pendente ? "warn" : "ok"}>
                        {p.pendente ? "a pagar" : "quitado"}
                      </Badge>
                    </div>
                    <ChevronRight
                      size={16}
                      style={{
                        color: C.inkSoft,
                        transform: expanded === p.id ? "rotate(90deg)" : "none",
                      }}
                    />
                  </div>
                </div>
                {expanded === p.id && (
                  <>
                    <ExtratoProdutor
                      produtorId={p.id}
                      nome={p.nome}
                      transacoes={transacoes}
                      setRecibo={setRecibo}
                      persistTabelaTransacao={persistTabelaTransacao}
                      showToast={showToast}
                    />
                    {editandoProdutorId === p.id ? (
                      <EditarProdutor
                        produtor={p}
                        onSalvar={editarProdutor}
                        onCancelar={(e) => {
                          e?.stopPropagation?.();
                          setEditandoProdutorId(null);
                        }}
                      />
                    ) : (
                      <div className="flex justify-between items-center mt-2">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditandoProdutorId(p.id);
                          }}
                          className="text-xs font-bold"
                          style={{ color: C.amber500 }}
                        >
                          ✏️ Editar Cadastro
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            excluirProdutor(p);
                          }}
                          className="text-xs font-bold"
                          style={{ color: "#B91C1C" }}
                        >
                          🗑️ Excluir
                        </button>
                      </div>
                    )}
                  </>
                )}
              </Card>
            );

            return (
              <>
                {qProdutores.trim() === "" && (
                  <>
                    <SectionTitle icon={Package}>Hoje</SectionTitle>
                    {produtoresHoje.length === 0 ? (
                      <Card>
                        <p className="text-sm" style={{ color: C.inkSoft }}>Nenhum produtor com movimento hoje.</p>
                      </Card>
                    ) : (
                      produtoresHoje.map(CardProdutor)
                    )}
                  </>
                )}

                <ListaCascata
                  titulo={qProdutores.trim() !== "" ? "Resultado da busca" : "Outros dias"}
                  icon={Calendar}
                  count={qProdutores.trim() !== "" ? produtoresBuscados.length : produtoresOutrosExibidos.length}
                  aberto={outrosProdutoresAbertos || qProdutores.trim() !== ""}
                  onToggle={() => setOutrosProdutoresAbertos((v) => !v)}
                  vazio="Nenhum produtor encontrado."
                >
                  {qProdutores.trim() === "" && (
                    <Field label="Ver um dia específico (opcional)">
                      <div className="flex gap-2">
                        <TextInput
                          type="date"
                          value={dataProdutores}
                          onChange={(e) => setDataProdutores(e.target.value)}
                          max={hoje}
                        />
                        {dataProdutores && (
                          <button
                            onClick={() => setDataProdutores("")}
                            className="px-3 rounded-lg text-xs font-bold"
                            style={{ background: C.cardAlt, color: C.inkSoft }}
                          >
                            Limpar
                          </button>
                        )}
                      </div>
                    </Field>
                  )}
                  {(qProdutores.trim() !== "" ? produtoresBuscados : produtoresOutrosExibidos).map(CardProdutor)}
                </ListaCascata>
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
}

// Recibo simples (HTML pra imprimir/salvar) do fechamento de comissão de um
// produtor — mesma técnica de "baixar HTML e imprimir" já usada nos vales de
// compra, só que aqui é um resumo do período em vez de uma carga do dia.
function imprimirFechamentoComissao(c, periodo, cadastros) {
  const produtor = cadastros.produtores.find((p) => p.id === c.produtorId);
  const linhasProduto = Object.entries(c.porProduto)
    .map(
      ([produto, dados]) =>
        `<tr><td>${produto}</td><td style="text-align:right">${dados.caixas.toFixed(1)}</td><td style="text-align:right">${fmtMoney(dados.valor)}</td></tr>`
    )
    .join("");
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Comissão - ${produtor?.nome || ""}</title>
  <style>body{font-family:Arial;margin:0;color:#1a1a1a}h1{font-size:18px}table{width:100%;border-collapse:collapse;margin-top:12px}th{background:#1E4A30;color:#fff;padding:8px;text-align:left}td{padding:8px;border-bottom:1px solid #ddd}.total{font-weight:bold;text-align:right;padding:14px;font-size:16px;border-top:3px solid #1E4A30;margin-top:10px}.info{background:#F0ECD8;padding:12px;border-radius:6px;margin-bottom:12px}${BARRA_IMPRESSAO_CSS}</style>
  </head><body>
  ${BARRA_IMPRESSAO_HTML}
  <div style="padding:24px">
  <h1>💰 VALE DE COMISSÃO — ${periodo === "mensal" ? "Mensal" : "Semanal"}</h1>
  <div class="info">
    <div><b>Produtor:</b> ${produtor?.nome || ""}</div>
    <div><b>Período:</b> ${c.desde ? new Date(c.desde + "T00:00:00").toLocaleDateString("pt-BR") + " até " : "desde o início até "}${new Date().toLocaleDateString("pt-BR")}</div>
    <div><b>Comissão:</b> ${c.percentual}%</div>
  </div>
  <table><thead><tr><th>Produto</th><th style="text-align:right">Caixas</th><th style="text-align:right">Valor Vendido</th></tr></thead>
  <tbody>${linhasProduto}</tbody></table>
  <div class="total">Total vendido: ${fmtMoney(c.totalValor)} — Comissão a pagar: ${fmtMoney(c.comissao)}</div>
  </div>
  </body></html>`;
  abrirImpressao(html, `Comissao-${slugify(produtor?.nome)}-${todayISO()}.html`);
}

function ComissoesView({ comissoesProdutores, transacoes, cadastros, persistTabelaTransacao, showToast }) {
  const [processando, setProcessando] = useState(null);
  const [historicoAberto, setHistoricoAberto] = useState(null);

  const fechar = async (c, periodo) => {
    if (c.totalCaixas <= 0) {
      showToast("Nada a fechar — sem vendas atribuídas a esse produtor ainda");
      return;
    }
    const confirmado = window.confirm(
      `Fechar comissão ${periodo === "mensal" ? "mensal" : "semanal"} de ${c.nome}?\n\n` +
        `Caixas vendidas: ${c.totalCaixas.toFixed(1)}\nValor vendido: ${fmtMoney(c.totalValor)}\n` +
        `Comissão (${c.percentual}%): ${fmtMoney(c.comissao)}\n\n` +
        `Isso gera um pagamento marcado como pago e zera a contagem — as vendas já contadas não entram de novo no próximo fechamento.`
    );
    if (!confirmado) return;
    setProcessando(c.produtorId);
    try {
      const hoje = todayISO();
      const pagamentoId = uid();
      const fechamento = {
        id: uid(),
        produtorId: c.produtorId,
        periodo,
        dataInicio: c.desde || null,
        dataFim: hoje,
        caixas: c.totalCaixas,
        valorVendido: c.totalValor,
        percentual: c.percentual,
        valorComissao: c.comissao,
        pagamentoId,
      };
      const pagamento = {
        id: pagamentoId,
        data: hoje,
        produtorId: c.produtorId,
        valor: c.comissao,
        tipo: "pagamento",
        formaPagamento: "COMISSAO",
        obs: `Comissão ${periodo === "mensal" ? "mensal" : "semanal"} — ${c.totalCaixas.toFixed(1)} cx vendidas`,
      };
      await persistTabelaTransacao("comissoesFechadas", [...(transacoes.comissoesFechadas || []), fechamento]);
      await persistTabelaTransacao("pagamentos", [pagamento, ...transacoes.pagamentos]);
      imprimirFechamentoComissao(c, periodo, cadastros);
      showToast("✅ Comissão fechada e vale gerado");
    } finally {
      setProcessando(null);
    }
  };

  if (comissoesProdutores.length === 0) {
    return (
      <Card>
        <div className="text-sm" style={{ color: C.inkSoft }}>
          Nenhum produtor cadastrado com pagamento por Comissão ainda.
        </div>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {comissoesProdutores.map((c) => (
        <Card key={c.produtorId}>
          <div className="flex items-center justify-between mb-2">
            <div className="font-bold" style={{ color: C.ink, fontFamily: displayFont }}>
              {c.nome}
            </div>
            <div className="text-xs font-bold" style={{ color: C.amber500 }}>
              {c.percentual}% de comissão
            </div>
          </div>
          <div className="text-xs mb-2" style={{ color: C.inkSoft }}>
            Período atual: {c.desde ? `desde ${new Date(c.desde + "T00:00:00").toLocaleDateString("pt-BR")}` : "desde o início"}
          </div>
          {Object.keys(c.porProduto).length === 0 ? (
            <div className="text-xs mb-2" style={{ color: C.inkSoft }}>
              Ainda não há venda atribuída a este produtor no período atual.
            </div>
          ) : (
            <div className="mb-2">
              {Object.entries(c.porProduto).map(([produto, dados]) => (
                <div key={produto} className="flex justify-between text-xs py-1" style={{ borderBottom: `1px solid ${C.line}` }}>
                  <span style={{ color: C.ink }}>{produto}</span>
                  <span style={{ color: C.inkSoft }}>
                    {dados.caixas.toFixed(1)} cx · {fmtMoney(dados.valor)}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-between text-sm font-bold mb-3" style={{ color: C.green700 }}>
            <span>Comissão a pagar</span>
            <span style={{ fontFamily: monoFont }}>{fmtMoney(c.comissao)}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => fechar(c, "semanal")}
              disabled={processando === c.produtorId}
              className="px-3 py-2 rounded-lg text-xs font-bold"
              style={{ background: C.cardAlt, color: C.ink, border: `1px solid ${C.line}` }}
            >
              Fechar Semanal
            </button>
            <button
              onClick={() => fechar(c, "mensal")}
              disabled={processando === c.produtorId}
              className="px-3 py-2 rounded-lg text-xs font-bold"
              style={{ background: C.green700, color: "#fff" }}
            >
              Fechar Mensal
            </button>
          </div>
          {c.historico.length > 0 && (
            <div className="mt-3">
              <button
                onClick={() => setHistoricoAberto(historicoAberto === c.produtorId ? null : c.produtorId)}
                className="text-xs font-bold"
                style={{ color: C.inkSoft }}
              >
                {historicoAberto === c.produtorId ? "▲ Ocultar histórico" : `▼ Ver histórico (${c.historico.length})`}
              </button>
              {historicoAberto === c.produtorId && (
                <div className="mt-2">
                  {c.historico.map((f) => (
                    <div key={f.id} className="flex justify-between text-xs py-1" style={{ borderBottom: `1px solid ${C.line}` }}>
                      <span style={{ color: C.inkSoft }}>
                        {f.periodo === "mensal" ? "Mensal" : "Semanal"} até {new Date(f.dataFim + "T00:00:00").toLocaleDateString("pt-BR")} · {Number(f.caixas).toFixed(1)} cx
                      </span>
                      <span style={{ color: C.ink }}>{fmtMoney(f.valorComissao)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}

function badgeStatusInfo(status) {
  if (status === "pago") return { label: "Pago", bg: C.green700, fg: "#fff" };
  if (status === "vencido") return { label: "Vencido", bg: C.rust, fg: "#fff" };
  return { label: "A vencer", bg: C.amber500, fg: "#1a1a1a" };
}

function LinhaDebito({ d, rotuloTipo, tipoRecibo, setRecibo }) {
  const info = badgeStatusInfo(d.status);
  const clicavel = Boolean(setRecibo && d.id && tipoRecibo);
  return (
    <div
      className="rounded-lg p-2 mb-1.5"
      style={{ background: C.cardAlt, border: `1px solid ${C.line}` }}
      onClick={
        clicavel
          ? (e) => {
              e.stopPropagation();
              setRecibo({ tipo: tipoRecibo, item: d });
            }
          : undefined
      }
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs" style={{ color: C.inkSoft, textDecoration: clicavel ? "underline" : "none" }}>
          {fmtDate(d.data)} · {rotuloTipo}
          {clicavel && " (ver vale)"}
        </span>
        <span
          className="text-xs font-bold px-2 py-0.5 rounded-full uppercase"
          style={{ background: info.bg, color: info.fg, flexShrink: 0 }}
        >
          {info.label}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 mt-1">
        <span className="text-xs" style={{ color: C.inkSoft }}>
          {d.status === "pago"
            ? d.dataQuitacao
              ? `Quitado em ${fmtDate(d.dataQuitacao)}${d.tipoQuitacao === "ajuste" ? " (via desconto)" : d.tipoQuitacao === "misto" ? " (pgto + desconto)" : ""}`
              : "Quitado"
            : d.status === "vencido"
            ? `Vencido há ${d.diasDesde - PRAZO_VENCIMENTO_DIAS} dia(s)`
            : `Vence em ${d.diasParaVencer} dia(s)`}
        </span>
        <span style={{ fontFamily: monoFont, fontWeight: 700, color: C.ink }}>{fmtMoney(d.valor)}</span>
      </div>
      {!d.pago && d.saldoAberto < d.valor && (
        <div className="text-xs mt-0.5" style={{ color: C.amber500 }}>
          Parcialmente coberto — falta {fmtMoney(d.saldoAberto)}
        </div>
      )}
    </div>
  );
}

function ListaPagamentos({ pagamentos, rotuloPagamento, onEstornar, linkadosComissao }) {
  if (pagamentos.length === 0) return null;
  const ordenados = [...pagamentos].sort((a, b) => (a.data < b.data ? 1 : -1));
  return (
    <div className="mt-3 pt-2 border-t" style={{ borderColor: C.line }}>
      <div className="text-xs font-bold uppercase tracking-wide mb-1.5" style={{ color: C.inkSoft }}>
        Histórico de {rotuloPagamento}
      </div>
      {ordenados.map((p, i) => {
        const estornado = !!p.estornado;
        const riscado = estornado ? "line-through" : "none";
        const podeEstornar = onEstornar && !estornado && !(linkadosComissao || new Set()).has(p.id);
        return (
          <div key={p.id || i} className="mb-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span style={{ color: C.inkSoft, textDecoration: riscado }}>
                {fmtDate(p.data)} ·{" "}
                {p.tipo === "ajuste" ? "Desconto/Ajuste" : p.formaPagamento || "Pagamento"}
                {p.obs ? ` · ${p.obs}` : ""}
              </span>
              <span
                style={{
                  fontFamily: monoFont,
                  fontWeight: 700,
                  color: estornado ? C.inkSoft : p.tipo === "ajuste" ? C.amber500 : C.green700,
                  textDecoration: riscado,
                }}
              >
                −{fmtMoney(p.valor)}
              </span>
            </div>
            {estornado && (
              <div style={{ color: C.inkSoft }}>
                Estornado em {fmtDate(String(p.estornadoEm || "").slice(0, 10))}
                {p.motivoEstorno ? `: ${p.motivoEstorno}` : ""}
              </div>
            )}
            {podeEstornar && (
              <button
                type="button"
                onClick={() => onEstornar(p)}
                className="underline"
                style={{ color: C.amber500 }}
              >
                Estornar (lançado por engano)
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

// Período do extrato (contas a pagar): por padrão o mês atual, com "De" e "até" editáveis.
function periodoMesAtual() {
  const [ano, mes] = todayISO().split("-").map(Number);
  const ultimoDia = new Date(ano, mes, 0).getDate();
  const m = String(mes).padStart(2, "0");
  return { de: `${ano}-${m}-01`, ate: `${ano}-${m}-${String(ultimoDia).padStart(2, "0")}` };
}
const dentroDoPeriodo = (data, p) => Boolean(data) && data >= p.de && data <= p.ate;
// Dívidas de antes do período (ainda em aberto) + as lançadas dentro do período.
function dividirDebitosPorPeriodo(debitos, p) {
  return {
    anteriores: debitos.filter((d) => d.data < p.de),
    doPeriodo: debitos.filter((d) => dentroDoPeriodo(d.data, p)),
  };
}

function FiltroPeriodoContas({ periodo, onMudar }) {
  const estiloCampo = { padding: "6px 8px", borderRadius: 8, border: `1px solid ${C.line}`, background: C.cardAlt, color: C.ink, fontSize: 12 };
  return (
    <div className="flex items-center gap-2 flex-wrap mb-2">
      <span className="text-xs" style={{ color: C.inkSoft }}>De</span>
      <input type="date" value={periodo.de} style={estiloCampo} onChange={(e) => onMudar({ ...periodo, de: e.target.value })} />
      <span className="text-xs" style={{ color: C.inkSoft }}>até</span>
      <input type="date" value={periodo.ate} style={estiloCampo} onChange={(e) => onMudar({ ...periodo, ate: e.target.value })} />
      <button type="button" className="text-xs font-bold underline" style={{ color: C.amber500 }} onClick={() => onMudar(periodoMesAtual())}>
        Mês atual
      </button>
    </div>
  );
}

function ExtratoCliente({ clienteId, nome, transacoes, setRecibo, persistTabelaTransacao, showToast }) {
  const [periodo, setPeriodo] = useState(periodoMesAtual);
  const vendasCliente = transacoes.vendas
    .filter((v) => v.clienteId === clienteId)
    .map((v) => ({ ...v, valor: v.valorFinal ?? v.valorTotal }));
  const recebimentosCliente = transacoes.recebimentos.filter((r) => r.clienteId === clienteId);

  if (vendasCliente.length === 0 && recebimentosCliente.length === 0) {
    return (
      <p className="text-xs mt-2 pt-2 border-t" style={{ color: C.inkSoft, borderColor: C.line }}>
        Sem lançamentos.
      </p>
    );
  }

  const debitosComStatus = calcularStatusPagamentos(
    vendasCliente,
    pagamentosValidos(recebimentosCliente),
    todayISO()
  ).sort((a, b) => (a.data < b.data ? 1 : -1));

  const estornarRecebimento = async (r) => {
    const motivo = (window.prompt("Motivo do estorno (ex.: lançado no cliente errado):") || "").trim();
    if (!motivo) return;
    if (!window.confirm(`Estornar o recebimento de ${fmtMoney(r.valor)} de ${fmtDate(r.data)}?\n\nEle sai do saldo do cliente, mas continua no histórico.`)) return;
    const nova = transacoes.recebimentos.map((x) =>
      x.id === r.id ? { ...x, estornado: true, estornadoEm: new Date().toISOString(), motivoEstorno: motivo } : x
    );
    await persistTabelaTransacao("recebimentos", nova);
    if (showToast) showToast("Recebimento estornado");
  };

  const { anteriores, doPeriodo } = dividirDebitosPorPeriodo(debitosComStatus, periodo);
  const pendentes = [...anteriores, ...doPeriodo].filter((d) => !d.pago && d.saldoAberto > 0.009);
  const totalPendente = pendentes.reduce((s, d) => s + d.saldoAberto, 0);
  const pagosPeriodo = recebimentosCliente.filter((r) => dentroDoPeriodo(r.data, periodo));
  const totalPago = pagosPeriodo.filter((r) => !r.estornado).reduce((s, r) => s + (Number(r.valor) || 0), 0);

  return (
    // Os cliques dentro do extrato não devem chegar ao card, que abre/fecha
    // a seção ao ser clicado — senão o filtro de datas fecha sozinho.
    <div className="mt-2 pt-2 border-t" style={{ borderColor: C.line }} onClick={(e) => e.stopPropagation()}>
      <FiltroPeriodoContas periodo={periodo} onMudar={setPeriodo} />
      <BotaoGerarPdfHtml
        gerarHtml={() =>
          gerarPDFPendencias(`Cliente ${nome || ""} (${fmtDate(periodo.de)} a ${fmtDate(periodo.ate)})`.trim(), pendentes, undefined, pagosPeriodo, true)
        }
        nomeArquivo={`Pendencias-Cliente-${slugify(nome)}-${todayISO()}.pdf`}
        chave={`pend-cli|${nome}|${periodo.de}|${periodo.ate}|${pendentes.length}`}
        className="w-full rounded-lg py-2 text-xs font-bold mb-2"
      />
      <button
        onClick={() =>
          gerarPDFPendencias(`Cliente ${nome || ""} (${fmtDate(periodo.de)} a ${fmtDate(periodo.ate)})`.trim(), pendentes, undefined, pagosPeriodo)
        }
        className="w-full rounded-lg py-2 text-xs font-bold mb-2"
        style={{ background: C.cardAlt, color: C.ink }}
      >
        📄 Relatório de pendências do cliente
      </button>
      <div className="text-xs font-bold mb-1" style={{ color: C.amber500 }}>
        Pendente: {fmtMoney(totalPendente)}
      </div>
      {pendentes.length === 0 && (
        <p className="text-xs mb-2" style={{ color: C.inkSoft }}>Nada pendente neste período.</p>
      )}
      {pendentes.map((d) => (
        <LinhaDebito key={d.id} d={d} rotuloTipo="Venda" tipoRecibo="venda" setRecibo={setRecibo} />
      ))}
      <div className="text-xs font-bold mt-3 mb-1" style={{ color: C.green700 }}>
        Pago no período: {fmtMoney(totalPago)}
      </div>
      <ListaPagamentos
        pagamentos={pagosPeriodo}
        rotuloPagamento="Recebimentos"
        onEstornar={persistTabelaTransacao ? estornarRecebimento : null}
      />
    </div>
  );
}

function ExtratoProdutor({ produtorId, nome, transacoes, setRecibo, persistTabelaTransacao, showToast }) {
  const [periodo, setPeriodo] = useState(periodoMesAtual);
  // Perdas descontadas dessas compras: reduzem caixas e valor a pagar (já saem no vale e no PDF de pendências)
  const perdasPorCompra = {};
  (transacoes.perdas || [])
    .filter((p) => p.produtorId === produtorId && p.compraId)
    .forEach((p) => {
      const acc = perdasPorCompra[p.compraId] || { qtd: 0, valor: 0 };
      acc.qtd += Number(p.quantidade) || 0;
      acc.valor += Number(p.valorPerdido) || 0;
      perdasPorCompra[p.compraId] = acc;
    });
  const comprasProdutor = transacoes.compras
    .filter((c) => c.produtorId === produtorId)
    .map((c) => {
      const perda = perdasPorCompra[c.id] || { qtd: 0, valor: 0 };
      return {
        ...c,
        quantidade: (Number(c.quantidade) || 0) - perda.qtd,
        valor: (c.valorFinal ?? c.valorTotal) - perda.valor,
      };
    });
  const pagamentosProdutor = transacoes.pagamentos.filter((p) => p.produtorId === produtorId);
  const perdasProdutor = (transacoes.perdas || []).filter((p) => p.produtorId === produtorId);
  // Pagamentos ligados a um fechamento de comissão não podem ser estornados aqui
  const linkadosComissao = new Set(
    (transacoes.comissoesFechadas || []).map((f) => f.pagamentoId).filter(Boolean)
  );

  if (comprasProdutor.length === 0 && pagamentosProdutor.length === 0 && perdasProdutor.length === 0) {
    return (
      <p className="text-xs mt-2 pt-2 border-t" style={{ color: C.inkSoft, borderColor: C.line }}>
        Sem lançamentos.
      </p>
    );
  }

  const debitosComStatus = calcularStatusPagamentos(
    comprasProdutor,
    pagamentosValidos(pagamentosProdutor),
    todayISO()
  ).sort((a, b) => (a.data < b.data ? 1 : -1));

  const estornarPagamento = async (p) => {
    const motivo = (window.prompt("Motivo do estorno (ex.: lançado no produtor errado):") || "").trim();
    if (!motivo) return;
    if (!window.confirm(`Estornar o pagamento de ${fmtMoney(p.valor)} de ${fmtDate(p.data)}?\n\nEle sai do saldo do produtor, mas continua no histórico.`)) return;
    const nova = transacoes.pagamentos.map((x) =>
      x.id === p.id ? { ...x, estornado: true, estornadoEm: new Date().toISOString(), motivoEstorno: motivo } : x
    );
    await persistTabelaTransacao("pagamentos", nova);
    if (showToast) showToast("Pagamento estornado");
  };

  const { anteriores, doPeriodo } = dividirDebitosPorPeriodo(debitosComStatus, periodo);
  const pendentes = [...anteriores, ...doPeriodo].filter((d) => !d.pago && d.saldoAberto > 0.009);
  const totalPendente = pendentes.reduce((s, d) => s + d.saldoAberto, 0);
  const pagosPeriodo = pagamentosProdutor.filter((p) => dentroDoPeriodo(p.data, periodo));
  const totalPago = pagosPeriodo.filter((p) => !p.estornado).reduce((s, p) => s + (Number(p.valor) || 0), 0);
  const perdasPeriodo = perdasProdutor.filter((p) => dentroDoPeriodo(p.data, periodo));
  const totalPerdasPeriodo = perdasPeriodo.reduce((s, p) => s + (Number(p.valorPerdido) || 0), 0);
  const totalPerdasTodas = perdasProdutor.reduce((s, p) => s + (Number(p.valorPerdido) || 0), 0);

  return (
    // Os cliques dentro do extrato não devem chegar ao card, que abre/fecha
    // a seção ao ser clicado — senão o filtro de datas fecha sozinho.
    <div className="mt-2 pt-2 border-t" style={{ borderColor: C.line }} onClick={(e) => e.stopPropagation()}>
      <FiltroPeriodoContas periodo={periodo} onMudar={setPeriodo} />
      <BotaoGerarPdfHtml
        gerarHtml={() =>
          gerarPDFPendencias(`Produtor ${nome || ""} (${fmtDate(periodo.de)} a ${fmtDate(periodo.ate)})`.trim(), pendentes, undefined, pagosPeriodo, true, perdasPeriodo)
        }
        nomeArquivo={`Pendencias-Produtor-${slugify(nome)}-${todayISO()}.pdf`}
        chave={`pend-prod|${nome}|${periodo.de}|${periodo.ate}|${pendentes.length}`}
        className="w-full rounded-lg py-2 text-xs font-bold mb-2"
      />
      <button
        onClick={() =>
          gerarPDFPendencias(`Produtor ${nome || ""} (${fmtDate(periodo.de)} a ${fmtDate(periodo.ate)})`.trim(), pendentes, undefined, pagosPeriodo, false, perdasPeriodo)
        }
        className="w-full rounded-lg py-2 text-xs font-bold mb-2"
        style={{ background: C.cardAlt, color: C.ink }}
      >
        📄 Relatório de pendências do produtor
      </button>
      <div className="text-xs font-bold mb-1" style={{ color: C.amber500 }}>
        Pendente: {fmtMoney(totalPendente)}
      </div>
      {totalPerdasTodas > 0 && (
        <div className="text-xs font-bold mb-1" style={{ color: "#C0392B" }}>
          Perdas já descontadas das compras (desde o início): -{fmtMoney(totalPerdasTodas)}
        </div>
      )}
      {pendentes.length === 0 && (
        <p className="text-xs mb-2" style={{ color: C.inkSoft }}>Nada pendente neste período.</p>
      )}
      {pendentes.map((d) => (
        <LinhaDebito key={d.id} d={d} rotuloTipo="Compra" tipoRecibo="compra" setRecibo={setRecibo} />
      ))}
      {perdasPeriodo.length > 0 && (
        <div className="mt-3">
          <div className="text-xs font-bold mb-1" style={{ color: "#C0392B" }}>
            Perdas descontadas no período: -{fmtMoney(totalPerdasPeriodo)}
          </div>
          {perdasPeriodo.map((p) => (
            <div key={p.id} className="text-xs mb-1" style={{ color: C.inkSoft }}>
              {fmtDate(p.data)} · {p.produto} · {Number(p.quantidade)} CX{p.motivo ? ` · ${p.motivo}` : ""} · -{fmtMoney(Number(p.valorPerdido) || 0)}
            </div>
          ))}
        </div>
      )}
      <div className="text-xs font-bold mt-3 mb-1" style={{ color: C.green700 }}>
        Pago no período: {fmtMoney(totalPago)}
      </div>
      <ListaPagamentos
        pagamentos={pagosPeriodo}
        rotuloPagamento="Pagamentos"
        onEstornar={persistTabelaTransacao ? estornarPagamento : null}
        linkadosComissao={linkadosComissao}
      />
    </div>
  );
}
