import { getSupabaseAdmin, getSupabasePublico, normalizarCodigoAcesso, DIAS_TESTE_GRATIS } from "../../lib/supabaseAdmin";
import { verificarMensalidade } from "../../lib/mensalidade";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, erro: "método não suportado" });
  }

  const { codigoAcesso, senha } = req.body || {};
  const codigo = normalizarCodigoAcesso(codigoAcesso);

  if (!codigo || !senha) {
    return res.status(400).json({ ok: false, erro: "Informe o código de acesso e a senha." });
  }

  try {
    const admin = getSupabaseAdmin();

    // 1) Acha o e-mail correspondente a esse código de acesso.
    const { data: empresa, error: erroBusca } = await admin
      .from("empresas")
      .select("*")
      .eq("codigo_acesso", codigo)
      .maybeSingle();

    if (erroBusca || !empresa) {
      return res.status(400).json({ ok: false, erro: "Código de acesso não encontrado." });
    }

    // 2) Confere a senha de verdade usando o sistema de autenticação do Supabase.
    const publico = getSupabasePublico();
    const { data: sessao, error: erroLogin } = await publico.auth.signInWithPassword({
      email: empresa.email,
      password: senha,
    });

    if (erroLogin) {
      return res.status(401).json({ ok: false, erro: "Código de acesso ou senha incorretos." });
    }

    // 3) Confere o prazo do teste grátis.
    const diasDesdeInicio = Math.floor(
      (Date.now() - new Date(empresa.trial_iniciado_em).getTime()) / 86400000
    );
    const diasRestantes = DIAS_TESTE_GRATIS - diasDesdeInicio;

    const infoEmpresa = {
      nomeEmpresa: empresa.nome_empresa,
      codigoAcesso: empresa.codigo_acesso,
      googleSheetId: empresa.google_sheet_id,
      ehPago: empresa.eh_pago,
      diasRestantesTeste: empresa.eh_pago ? null : Math.max(diasRestantes, 0),
      trialIniciadoEm: empresa.trial_iniciado_em,
    };

    if (!empresa.eh_pago && diasRestantes < 0) {
      // Login confirmado (senha certa), mas teste venceu — devolve os dados
      // da empresa mesmo assim, pra tela de "Assinar agora" poder usar o
      // nome/código na mensagem de WhatsApp, sem liberar acesso ao app.
      return res.status(403).json({
        ok: false,
        erro: "Seu teste grátis de 30 dias expirou.",
        testeExpirado: true,
        empresa: infoEmpresa,
      });
    }

    // Empresa paga com mensalidade do mês anterior em aberto: mesma tela de bloqueio do teste vencido.
    const mensalidade = await verificarMensalidade(empresa);
    if (mensalidade.bloqueada) {
      return res.status(403).json({
        ok: false,
        erro: `Mensalidade de ${mensalidade.mesReferencia} em aberto.`,
        mensalidadeVencida: true,
        mesReferencia: mensalidade.mesReferencia,
        empresa: infoEmpresa,
      });
    }

    return res.status(200).json({
      ok: true,
      sessao: {
        access_token: sessao.session.access_token,
        refresh_token: sessao.session.refresh_token,
      },
      empresa: infoEmpresa,
    });
  } catch (e) {
    return res.status(500).json({ ok: false, erro: String(e && e.message ? e.message : e) });
  }
}
