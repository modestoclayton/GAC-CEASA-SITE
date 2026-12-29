import { createClient } from "@supabase/supabase-js";

// Cliente Supabase "vestindo a identidade" de quem fez login — assim, toda
// consulta já respeita sozinha as regras de RLS (cada empresa só vê a
// própria linha), sem eu precisar filtrar isso manualmente no código.
function getSupabaseComToken(token) {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

import { verificarMensalidade } from "../../lib/mensalidade";

const DIAS_TESTE_GRATIS = 30;

// Confirma que o token é válido, acha a empresa dona dele, e barra se o
// teste grátis já venceu (e ainda não virou pago).
async function resolverEmpresaAutenticada(token) {
  if (!token) return { erro: "Não autenticado. Faça login novamente." };

  const supabase = getSupabaseComToken(token);
  const {
    data: { user },
    error: erroUser,
  } = await supabase.auth.getUser();

  if (erroUser || !user) {
    return { erro: "Sessão expirada. Faça login novamente." };
  }

  const { data: empresa, error: erroEmpresa } = await supabase.from("empresas").select("*").single();
  if (erroEmpresa || !empresa) {
    return { erro: "Empresa não encontrada pra esse usuário." };
  }

  const diasDesdeInicio = Math.floor((Date.now() - new Date(empresa.trial_iniciado_em).getTime()) / 86400000);
  if (!empresa.eh_pago && diasDesdeInicio > DIAS_TESTE_GRATIS) {
    return {
      erro: "Seu teste grátis de 30 dias expirou. Entre em contato pra ativar o plano pago.",
      testeExpirado: true,
    };
  }

  const mensalidade = await verificarMensalidade(empresa);
  if (mensalidade.bloqueada) {
    return {
      erro: `Mensalidade de ${mensalidade.mesReferencia} em aberto. Pague via Pix para liberar o acesso.`,
      mensalidadeVencida: true,
    };
  }

  return { supabase, empresa };
}

// ------------------------------------------------------------------------
// Nomes das tabelas: como o app chama (camelCase) x como o banco chama
// (nome da tabela em si, geralmente snake_case).
// ------------------------------------------------------------------------
const TABELAS_CADASTROS = {
  produtos: "produtos",
  clientes: "clientes",
  produtores: "produtores",
  compradoresVendedores: "equipe",
  tiposDespesa: "tipos_despesa",
};
// Dias fechados: a identificação é empresa + data (cada empresa fecha o seu dia).
const CHAVE_CONFLITO_DIAS = "empresa_id,id";
function chaveConflito(tabelaDB) {
  return tabelaDB === "dias_finalizados" || tabelaDB === "dias_finalizados_vendas" ? CHAVE_CONFLITO_DIAS : "id";
}
const TABELAS_TRANSACOES = {
  compras: "compras",
  vendas: "vendas",
  recebimentos: "recebimentos",
  pagamentos: "pagamentos",
  perdas: "perdas",
  despesas: "despesas",
  diasFinalizados: "dias_finalizados",
  diasFinalizadosVendas: "dias_finalizados_vendas",
  comissoesFechadas: "comissoes_fechadas",
  pedidosAumento: "pedidos_aumento",
  pedidosDistribuidor: "pedidos_distribuidor",
};

// ------------------------------------------------------------------------
// Conversão: objeto do app (camelCase) <-> linha do banco (snake_case)
// ------------------------------------------------------------------------
function paraLinha(chaveJS, empresaId, r) {
  if (chaveJS === "produtos") {
    return {
      id: r.id,
      empresa_id: empresaId,
      codigo: r.codigo || null,
      nome: r.nome || "",
      unidade: r.unidade || "CX",
      kg_por_caixa: r.kgPorCaixa || 0,
      custo_medio: r.custoMedio || 0,
      preco_venda: r.precoVenda || 0,
      estoque_minimo: r.estoqueMinimo || 0,
    };
  }
  if (chaveJS === "clientes") {
    return {
      id: r.id,
      empresa_id: empresaId,
      codigo: r.codigo || null,
      nome: r.nome || "",
      cidade: r.cidade || "",
      limite_credito: r.limiteCredito || 0,
      pagamento: r.pagamento || "BOLETO",
      tem_desconto_fundo_rural: !!r.temDescontoFundoRural,
    };
  }
  if (chaveJS === "produtores") {
    return {
      id: r.id,
      empresa_id: empresaId,
      codigo: r.codigo || null,
      nome: r.nome || "",
      cidade: r.cidade || "",
      telefone: r.telefone || "",
      tem_cnpj: !!r.temCNPJ,
      tem_desconto_fundo_rural: !!r.temDescontoFundoRural,
      pagamento: r.pagamento || "DINHEIRO",
      chave_pix: r.chavePix || "",
      comissao_percentual: r.comissaoPercentual || 0,
    };
  }
  if (chaveJS === "compradoresVendedores") {
    // Entradas antigas podiam ser só um texto puro (nome do gestor)
    if (typeof r === "string") {
      return { id: r, empresa_id: empresaId, nome: r, funcao: "gestor", clientes_ids: [] };
    }
    return {
      id: r.id,
      empresa_id: empresaId,
      nome: r.nome || "",
      funcao: r.funcao || "gestor",
      clientes_ids: Array.isArray(r.clientesIds) ? r.clientesIds : [],
    };
  }
  if (chaveJS === "compras") {
    return {
      id: r.id,
      empresa_id: empresaId,
      data: r.data,
      produtor_id: r.produtorId || null,
      cliente_destino: r.clienteDestino || null,
      para_estoque: !!r.paraEstoque,
      produto: r.produto || "",
      cargueiro: r.cargueiro || "",
      quantidade: r.quantidade || 0,
      quantidade_caixas: r.quantidadeCaixas || 0,
      valor_unitario: r.valorUnit || 0,
      valor_total: r.valorTotal || 0,
      desconto: r.desconto || 0,
      valor_final: r.valorFinal || 0,
      entrega_confirmada: !!r.entregaConfirmada,
      quantidade_recebida: r.quantidadeRecebida ?? null,
      divergencia: r.divergencia ?? null,
      cancelada: !!r.cancelada,
      cancelada_em: r.canceladaEm || null,
      pedido_id: r.pedidoId || null,
      fechada_em: r.fechadaEm || null,
    };
  }
  if (chaveJS === "vendas") {
    const entrega = r.entrega || {};
    return {
      id: r.id,
      empresa_id: empresaId,
      data: r.data,
      cliente_id: r.clienteId || null,
      avista: !!r.avista,
      nome_avulso: r.nomeAvulso || null,
      grupo_avista: r.grupoAvista || null,
      produto: r.produto || "",
      quantidade: r.quantidade || 0,
      quantidade_caixas: r.quantidadeCaixas || 0,
      preco_unitario: r.precoUnit || 0,
      valor_total: r.valorTotal || 0,
      desconto: r.desconto || 0,
      valor_final: r.valorFinal || 0,
      status: r.status || "Pendente",
      entrega_placa: entrega.placa || null,
      entrega_local: entrega.localEntrega || null,
      entrega_carregador: entrega.carregador || null,
      caixas_emprestadas: !!entrega.caixasEmprestadas,
      obs_caixas: entrega.obsCaixas || null,
      entrega_confirmada: !!entrega.confirmada,
      cancelada: !!r.cancelada,
      cancelada_em: r.canceladaEm || null,
      fechada_em: r.fechadaEm || null,
    };
  }
  if (chaveJS === "recebimentos") {
    return {
      id: r.id,
      empresa_id: empresaId,
      data: r.data,
      cliente_id: r.clienteId || null,
      valor: r.valor || 0,
      tipo: r.tipo || "pagamento",
      forma_pagamento: r.formaPagamento || null,
      observacao: r.obs || "",
      estornado: !!r.estornado,
      estornado_em: r.estornadoEm || null,
      motivo_estorno: r.motivoEstorno || null,
    };
  }
  if (chaveJS === "pagamentos") {
    return {
      id: r.id,
      empresa_id: empresaId,
      data: r.data,
      produtor_id: r.produtorId || null,
      valor: r.valor || 0,
      tipo: r.tipo || "pagamento",
      forma_pagamento: r.formaPagamento || null,
      observacao: r.obs || "",
      estornado: !!r.estornado,
      estornado_em: r.estornadoEm || null,
      motivo_estorno: r.motivoEstorno || null,
    };
  }
  if (chaveJS === "tiposDespesa") {
    return { id: r.id, empresa_id: empresaId, nome: r.nome || "" };
  }
  if (chaveJS === "despesas") {
    return {
      id: r.id,
      empresa_id: empresaId,
      data: r.data,
      tipo_id: r.tipoId || null,
      nome_tipo: r.nomeTipo || "",
      valor: r.valor || 0,
      obs: r.obs || "",
    };
  }
  if (chaveJS === "perdas") {
    return {
      id: r.id,
      empresa_id: empresaId,
      data: r.data,
      produto: r.produto || "",
      quantidade: r.quantidade || 0,
      motivo: r.motivo || "",
      valor_perdido: r.valorPerdido || 0,
      produtor_id: r.produtorId || null,
      compra_id: r.compraId || null,
      preco_compra: r.precoCompra || 0,
    };
  }
  if (chaveJS === "diasFinalizados" || chaveJS === "diasFinalizadosVendas") {
    const dataStr = typeof r === "string" ? r : "";
    return { id: dataStr, empresa_id: empresaId, data_finalizada: dataStr };
  }
  if (chaveJS === "comissoesFechadas") {
    return {
      id: r.id,
      empresa_id: empresaId,
      produtor_id: r.produtorId || null,
      periodo: r.periodo || "semanal",
      data_inicio: r.dataInicio || null,
      data_fim: r.dataFim || null,
      caixas: r.caixas || 0,
      valor_vendido: r.valorVendido || 0,
      percentual: r.percentual || 0,
      valor_comissao: r.valorComissao || 0,
      pagamento_id: r.pagamentoId || null,
    };
  }
  if (chaveJS === "pedidosAumento") {
    return {
      id: r.id,
      empresa_id: empresaId,
      cliente_id: r.clienteId || null,
      distribuidor_nome: r.distribuidorNome || "",
      produto: r.produto || "",
      quantidade_extra: r.quantidadeExtra || 0,
      observacao: r.observacao || "",
      data: r.data || null,
      status: r.status || "pendente",
      criado_em: r.criadoEm || null,
    };
  }
  // Pedido feito pelo Distribuidor ANTES da compra (o que ele quer que
  // compre pra ele naquele dia) — diferente do pedidosAumento, que é pedir
  // mais depois que a compra do dia já rolou. Não guarda "status": se foi
  // atendido ou não é calculado sozinho comparando com as compras do dia
  // (mesma empresa + mesmo produto), não é um campo fixo no banco.
  if (chaveJS === "pedidosDistribuidor") {
    return {
      id: r.id,
      empresa_id: empresaId,
      cliente_id: r.clienteId || null,
      distribuidor_nome: r.distribuidorNome || "",
      produto: r.produto || "",
      quantidade: r.quantidade || 0,
      observacao: r.observacao || "",
      data: r.data || null,
      criado_em: r.criadoEm || null,
    };
  }
  return null;
}

function paraObjeto(chaveJS, linha) {
  if (chaveJS === "produtos") {
    return {
      id: linha.id,
      codigo: linha.codigo,
      nome: linha.nome,
      unidade: linha.unidade,
      kgPorCaixa: Number(linha.kg_por_caixa) || 0,
      custoMedio: Number(linha.custo_medio) || 0,
      precoVenda: Number(linha.preco_venda) || 0,
      estoqueMinimo: Number(linha.estoque_minimo) || 0,
    };
  }
  if (chaveJS === "clientes") {
    return {
      id: linha.id,
      codigo: linha.codigo,
      nome: linha.nome,
      cidade: linha.cidade,
      limiteCredito: Number(linha.limite_credito) || 0,
      pagamento: linha.pagamento,
      temDescontoFundoRural: !!linha.tem_desconto_fundo_rural,
    };
  }
  if (chaveJS === "produtores") {
    return {
      id: linha.id,
      codigo: linha.codigo,
      nome: linha.nome,
      cidade: linha.cidade,
      telefone: linha.telefone,
      temCNPJ: !!linha.tem_cnpj,
      temDescontoFundoRural: !!linha.tem_desconto_fundo_rural,
      pagamento: linha.pagamento,
      chavePix: linha.chave_pix,
      comissaoPercentual: Number(linha.comissao_percentual) || 0,
    };
  }
  if (chaveJS === "compradoresVendedores") {
    return {
      id: linha.id,
      nome: linha.nome,
      funcao: linha.funcao,
      clientesIds: Array.isArray(linha.clientes_ids) ? linha.clientes_ids : [],
    };
  }
  if (chaveJS === "compras") {
    return {
      id: linha.id,
      data: linha.data,
      produtorId: linha.produtor_id,
      clienteDestino: linha.cliente_destino,
      paraEstoque: !!linha.para_estoque,
      produto: linha.produto,
      cargueiro: linha.cargueiro,
      quantidade: Number(linha.quantidade) || 0,
      quantidadeCaixas: Number(linha.quantidade_caixas) || 0,
      valorUnit: Number(linha.valor_unitario) || 0,
      valorTotal: Number(linha.valor_total) || 0,
      desconto: Number(linha.desconto) || 0,
      valorFinal: Number(linha.valor_final) || 0,
      entregaConfirmada: !!linha.entrega_confirmada,
      quantidadeRecebida: linha.quantidade_recebida,
      divergencia: linha.divergencia,
      cancelada: !!linha.cancelada,
      canceladaEm: linha.cancelada_em || null,
      pedidoId: linha.pedido_id || null,
      fechadaEm: linha.fechada_em || null,
    };
  }
  if (chaveJS === "vendas") {
    const temEntrega = linha.entrega_placa || linha.entrega_local || linha.entrega_carregador;
    return {
      id: linha.id,
      data: linha.data,
      clienteId: linha.cliente_id,
      avista: !!linha.avista,
      nomeAvulso: linha.nome_avulso || null,
      grupoAvista: linha.grupo_avista || null,
      produto: linha.produto,
      quantidade: Number(linha.quantidade) || 0,
      quantidadeCaixas: Number(linha.quantidade_caixas) || 0,
      precoUnit: Number(linha.preco_unitario) || 0,
      valorTotal: Number(linha.valor_total) || 0,
      desconto: Number(linha.desconto) || 0,
      valorFinal: Number(linha.valor_final) || 0,
      status: linha.status,
      entrega: temEntrega
        ? {
            placa: linha.entrega_placa || "",
            localEntrega: linha.entrega_local || "",
            carregador: linha.entrega_carregador || "",
            caixasEmprestadas: !!linha.caixas_emprestadas,
            obsCaixas: linha.obs_caixas || "",
            confirmada: !!linha.entrega_confirmada,
          }
        : null,
      cancelada: !!linha.cancelada,
      canceladaEm: linha.cancelada_em || null,
      fechadaEm: linha.fechada_em || null,
    };
  }
  if (chaveJS === "recebimentos") {
    return {
      id: linha.id,
      data: linha.data,
      clienteId: linha.cliente_id,
      valor: Number(linha.valor) || 0,
      tipo: linha.tipo,
      formaPagamento: linha.forma_pagamento,
      obs: linha.observacao,
      estornado: !!linha.estornado,
      estornadoEm: linha.estornado_em || null,
      motivoEstorno: linha.motivo_estorno || null,
    };
  }
  if (chaveJS === "pagamentos") {
    return {
      id: linha.id,
      data: linha.data,
      produtorId: linha.produtor_id,
      valor: Number(linha.valor) || 0,
      tipo: linha.tipo,
      formaPagamento: linha.forma_pagamento,
      obs: linha.observacao,
      estornado: !!linha.estornado,
      estornadoEm: linha.estornado_em || null,
      motivoEstorno: linha.motivo_estorno || null,
    };
  }
  if (chaveJS === "tiposDespesa") {
    return { id: linha.id, nome: linha.nome };
  }
  if (chaveJS === "despesas") {
    return {
      id: linha.id,
      data: linha.data,
      tipoId: linha.tipo_id,
      nomeTipo: linha.nome_tipo,
      valor: Number(linha.valor) || 0,
      obs: linha.obs,
    };
  }
  if (chaveJS === "perdas") {
    return {
      id: linha.id,
      data: linha.data,
      produto: linha.produto,
      quantidade: Number(linha.quantidade) || 0,
      motivo: linha.motivo,
      valorPerdido: Number(linha.valor_perdido) || 0,
      produtorId: linha.produtor_id || null,
      compraId: linha.compra_id || null,
      precoCompra: Number(linha.preco_compra) || 0,
    };
  }
  if (chaveJS === "diasFinalizados" || chaveJS === "diasFinalizadosVendas") {
    return linha.data_finalizada;
  }
  if (chaveJS === "comissoesFechadas") {
    return {
      id: linha.id,
      produtorId: linha.produtor_id,
      periodo: linha.periodo,
      dataInicio: linha.data_inicio,
      dataFim: linha.data_fim,
      caixas: Number(linha.caixas) || 0,
      valorVendido: Number(linha.valor_vendido) || 0,
      percentual: Number(linha.percentual) || 0,
      valorComissao: Number(linha.valor_comissao) || 0,
      pagamentoId: linha.pagamento_id,
    };
  }
  if (chaveJS === "pedidosAumento") {
    return {
      id: linha.id,
      clienteId: linha.cliente_id,
      distribuidorNome: linha.distribuidor_nome,
      produto: linha.produto,
      quantidadeExtra: Number(linha.quantidade_extra) || 0,
      observacao: linha.observacao,
      data: linha.data,
      status: linha.status,
      criadoEm: linha.criado_em,
    };
  }
  if (chaveJS === "pedidosDistribuidor") {
    return {
      id: linha.id,
      clienteId: linha.cliente_id,
      distribuidorNome: linha.distribuidor_nome,
      produto: linha.produto,
      quantidade: Number(linha.quantidade) || 0,
      observacao: linha.observacao,
      data: linha.data,
      criadoEm: linha.criado_em,
    };
  }
  return linha;
}

// Sincroniza uma tabela inteira: insere/atualiza tudo que veio do app
// (upsert) e apaga do banco o que não está mais na lista (foi excluído
// no app) — reproduz o mesmo efeito de "limpar e reescrever tudo" que a
// planilha tinha, mas sem precisar reescrever linha que não mudou.
async function sincronizarTabela(supabase, tabelaDB, empresaId, chaveJS, registrosJS) {
  const linhas = (registrosJS || [])
    .map((r) => paraLinha(chaveJS, empresaId, r))
    .filter((l) => l && l.id);

  if (linhas.length > 0) {
    const { error } = await supabase.from(tabelaDB).upsert(linhas, { onConflict: chaveConflito(tabelaDB) });
    if (error) throw new Error(`upsert em "${tabelaDB}": ${error.message}`);
  }

  const idsAtuais = linhas.map((l) => l.id);
  let query = supabase.from(tabelaDB).delete().eq("empresa_id", empresaId);
  if (idsAtuais.length > 0) {
    query = query.not("id", "in", `(${idsAtuais.map((id) => `"${id}"`).join(",")})`);
  }
  const { error: erroDelete } = await query;
  if (erroDelete) throw new Error(`limpeza em "${tabelaDB}": ${erroDelete.message}`);
}

export default async function handler(req, res) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

  const resolvido = await resolverEmpresaAutenticada(token);
  if (resolvido.erro) {
    const bloqueio = !!(resolvido.testeExpirado || resolvido.mensalidadeVencida);
    return res.status(bloqueio ? 403 : 401).json({
      ok: false,
      erro: resolvido.erro,
      testeExpirado: !!resolvido.testeExpirado,
      mensalidadeVencida: !!resolvido.mensalidadeVencida,
    });
  }
  const { supabase, empresa } = resolvido;

  // O Supabase devolve no máximo 1.000 linhas por consulta. Lemos em páginas,
  // senão empresas com muitos lançamentos perdem os mais recentes (os de hoje).
  const lerTodas = async (tabelaDB) => {
    const tamanho = 1000;
    let linhas = [];
    for (let inicio = 0; ; inicio += tamanho) {
      const { data, error } = await supabase
        .from(tabelaDB)
        .select("*")
        .eq("empresa_id", empresa.id)
        .order("id", { ascending: true })
        .range(inicio, inicio + tamanho - 1);
      if (error) throw new Error(`leitura de "${tabelaDB}": ${error.message}`);
      linhas = linhas.concat(data || []);
      if (!data || data.length < tamanho) break;
    }
    return linhas;
  };

  try {
    if (req.method === "GET") {
      const cadastros = {};
      for (const [chaveJS, tabelaDB] of Object.entries(TABELAS_CADASTROS)) {
        const linhas = await lerTodas(tabelaDB);
        cadastros[chaveJS] = linhas.map((linha) => paraObjeto(chaveJS, linha));
      }

      const transacoes = {};
      for (const [chaveJS, tabelaDB] of Object.entries(TABELAS_TRANSACOES)) {
        const linhas = await lerTodas(tabelaDB);
        transacoes[chaveJS] = linhas.map((linha) => paraObjeto(chaveJS, linha));
      }

      return res.status(200).json({ ok: true, cadastros, transacoes });
    }

    if (req.method === "POST") {
      const { type, data } = req.body || {};

      // Envio por diferença: só as linhas novas/alteradas (upserts) e os ids
      // apagados (deletes) de cada tabela. Não mexe no que não veio — evita
      // reescrever o histórico inteiro a cada ação.
      if (type === "transacoes_delta") {
        const erros = [];
        // Os dias fechados vêm primeiro: são pequenos e precisam ser gravados mesmo que
        // a gravação das tabelas grandes (vendas, compras) seja interrompida.
        const ORDEM_PRIORITARIA = ["diasFinalizados", "diasFinalizadosVendas"];
        const entradasDelta = [
          ...ORDEM_PRIORITARIA.map((k) => [k, TABELAS_TRANSACOES[k]]),
          ...Object.entries(TABELAS_TRANSACOES).filter(([k]) => !ORDEM_PRIORITARIA.includes(k)),
        ];
        for (const [chaveJS, tabelaDB] of entradasDelta) {
          try {
            const upserts = Array.isArray(data?.upserts?.[chaveJS]) ? data.upserts[chaveJS] : [];
            const linhas = upserts.map((r) => paraLinha(chaveJS, empresa.id, r)).filter((l) => l && l.id);
            for (let i = 0; i < linhas.length; i += 500) {
              const { error } = await supabase.from(tabelaDB).upsert(linhas.slice(i, i + 500), { onConflict: chaveConflito(tabelaDB) });
              if (error) throw new Error(`upsert em "${tabelaDB}": ${error.message}`);
            }
            const apagar = Array.isArray(data?.deletes?.[chaveJS]) ? data.deletes[chaveJS].filter(Boolean) : [];
            for (let i = 0; i < apagar.length; i += 500) {
              const { error } = await supabase
                .from(tabelaDB)
                .delete()
                .eq("empresa_id", empresa.id)
                .in("id", apagar.slice(i, i + 500));
              if (error) throw new Error(`apagar em "${tabelaDB}": ${error.message}`);
            }
          } catch (e) {
            erros.push((e && e.message) || String(e));
          }
        }
        if (erros.length > 0) {
          return res.status(500).json({ ok: false, erro: erros.join(" | ") });
        }
        return res.status(200).json({ ok: true });
      }

      const mapa = type === "cadastros" ? TABELAS_CADASTROS : TABELAS_TRANSACOES;

      const erros = [];
      for (const [chaveJS, tabelaDB] of Object.entries(mapa)) {
        if (Array.isArray(data?.[chaveJS])) {
          try {
            await sincronizarTabela(supabase, tabelaDB, empresa.id, chaveJS, data[chaveJS]);
          } catch (e) {
            erros.push((e && e.message) || String(e));
          }
        }
      }

      if (erros.length > 0) {
        return res.status(500).json({ ok: false, erro: erros.join(" | ") });
      }
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ ok: false, erro: "método não suportado" });
  } catch (err) {
    return res.status(500).json({ ok: false, erro: String(err && err.message ? err.message : err) });
  }
}
