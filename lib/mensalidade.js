// Regra de mensalidade para empresas pagas.
// A mensalidade de cada mês vence dia 30. Se o mês anterior não estiver marcado
// como pago no painel admin, o acesso fica bloqueado a partir do dia 1º.
// Só vale a partir de PRIMEIRO_MES_COBRADO (dezembro/2026, bloqueio em 01/01/2027),
// para não bloquear ninguém pela cobrança de meses anteriores à regra.
// Se a consulta falhar, o acesso NÃO é bloqueado (falha aberta).

import { getSupabaseAdmin } from "./supabaseAdmin";

const PRIMEIRO_MES_COBRADO = { ano: 2026, mes: 12 };

export const NOMES_MES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

// Data de hoje no fuso de Brasília (UTC-3), sem depender do fuso do servidor.
function hojeBrasilia() {
  const d = new Date(Date.now() - 3 * 3600 * 1000);
  return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 };
}

// Retorna { bloqueada, ano, mes }. Empresa em teste nunca é bloqueada por aqui.
export async function verificarMensalidade(empresa) {
  if (!empresa || !empresa.eh_pago) return { bloqueada: false };

  const hoje = hojeBrasilia();
  let ano = hoje.ano;
  let mes = hoje.mes - 1;
  if (mes === 0) {
    mes = 12;
    ano -= 1;
  }

  if (ano * 100 + mes < PRIMEIRO_MES_COBRADO.ano * 100 + PRIMEIRO_MES_COBRADO.mes) {
    return { bloqueada: false };
  }

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from("mensalidades")
    .select("mes")
    .eq("empresa_id", empresa.id)
    .eq("ano", ano)
    .eq("mes", mes)
    .maybeSingle();

  if (error) {
    console.error("verificarMensalidade: falha na consulta, acesso liberado", error.message);
    return { bloqueada: false };
  }

  return { bloqueada: !data, ano, mes, mesReferencia: `${NOMES_MES[mes - 1]}/${ano}` };
}
