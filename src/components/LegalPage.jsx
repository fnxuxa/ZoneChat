import { useEffect } from 'react'
import { ArrowLeft, FileText, MapPin, Shield } from 'lucide-react'

const updatedAt = '19 de novembro de 2026'

const pages = {
  '/politica-de-privacidade': {
    title: 'Política de Privacidade | ZoneChat',
    description: 'Política de Privacidade do ZoneChat: quais dados usamos, por quanto tempo guardamos e como pedir exclusão.',
    eyebrow: 'Privacidade',
    heading: 'Política de Privacidade',
    icon: Shield,
    sections: [
      {
        title: '1. Quem somos',
        body: [
          'O ZoneChat é um app de conversa online com mural por cidade, estado e Brasil, chat privado entre usuários e a Sala +18, um espaço opcional somente para maiores de 18 anos.',
          'Esta Política explica quais dados pessoais tratamos, para que, por quanto tempo e quais são os seus direitos, nos termos da Lei Geral de Proteção de Dados (Lei 13.709/2018 — LGPD).',
        ],
      },
      {
        title: '2. Dados que tratamos',
        body: [
          'Conta: identificador de usuário, e-mail (quando você cria conta com e-mail ou Google), apelido, cor e foto de avatar, fotos de perfil, gênero informado, indicação de conta convidada e, se você preencher, idade e bio.',
          'Data de nascimento: pedida para entrar na Sala +18 ou no fluxo de entrada rápida. Ela é usada para confirmar que você tem 18 anos ou mais e para exibir apenas a sua idade (nunca a data completa) a outros usuários da Sala +18.',
          'Local escolhido: cidade e estado que você mesmo seleciona na lista oficial do IBGE. Não usamos GPS nem a sua localização exata.',
          'Preferências e atividade: o que você procura na Sala +18 (mulheres, homens ou todos), se está visível na sala, horário da última atividade (para mostrar quem está online), opção de esconder a cidade, posts, respostas, curtidas, mensagens, mídias enviadas, visitas a perfis, bloqueios e denúncias.',
          'Pagamentos: são processados pelo Mercado Pago. Guardamos o pedido (produto, valor, status, identificador do pagamento) e a resposta do Mercado Pago, que pode incluir o e-mail do pagador e dados parciais do meio de pagamento, como bandeira e últimos dígitos do cartão. Nunca recebemos nem armazenamos o número completo do cartão.',
          'Dados técnicos: registros de acesso e de erro necessários para segurança, notificações push (se você autorizar) e métricas de visitas agregadas, sem cookies, pela Vercel Web Analytics.',
        ],
      },
      {
        title: '3. Para que usamos os dados',
        body: [
          'Para criar e manter sua conta, mostrar seus posts no mural da sua cidade, estado e Brasil, entregar mensagens, exibir quem está online na Sala +18 e aplicar os filtros que você escolher.',
          'Para segurança e moderação: confirmar a idade mínima, aplicar limites de uso (como o limite diário de conversas novas), investigar denúncias, aplicar bloqueios e banimentos e prevenir spam, golpes e abuso.',
          'Para recursos pagos: liberar o Passe Premium e o destaque de perfil após a aprovação do pagamento e mostrar ao comprador quantas pessoas viram o perfil pelo destaque.',
          'Bases legais (LGPD, art. 7º): execução do contrato (prestar o serviço que você pediu), cumprimento de obrigação legal, legítimo interesse (segurança e prevenção a fraudes) e consentimento, quando você ativa recursos opcionais como notificações e a Sala +18.',
        ],
      },
      {
        title: '4. O que outras pessoas veem',
        body: [
          'No mural e no chat: seu apelido, avatar, posts e as mensagens que você enviou para elas.',
          'Na Sala +18 (só se você entrar nela): apelido, idade, gênero, cidade e estado (ou só o estado, se você escolher esconder a cidade) e se você está online.',
          'No mural do Brasil, a cidade de ninguém é exibida, apenas o estado. Sua data de nascimento, e-mail e dados de pagamento nunca são mostrados a outros usuários.',
        ],
      },
      {
        title: '5. Por quanto tempo guardamos',
        body: [
          'Mensagens do chat privado e dos grupos: apagadas automaticamente após 48 horas.',
          'Posts do mural: deixam de aparecer após 24 horas (72 horas para Premium) e são apagados do banco 7 dias depois disso.',
          'Stories: 24 horas. Registros de visitas ao perfil: 2 dias.',
          'Contas de convidado sem atividade: apagadas após 15 dias.',
          'Contas com e-mail: mantidas enquanto você usar o serviço ou até você pedir a exclusão.',
          'Denúncias, bloqueios, banimentos e registros de pagamento podem ser mantidos por mais tempo quando necessário para segurança, defesa em processos ou obrigações legais e fiscais.',
        ],
      },
      {
        title: '6. Com quem compartilhamos',
        body: [
          'Apenas com fornecedores necessários para operar o app: Supabase (autenticação, banco de dados, armazenamento e tempo real), Vercel (hospedagem e métricas agregadas), Mercado Pago (pagamentos), Google (quando você escolhe entrar com Google) e os serviços de notificação push do seu navegador.',
          'Para mostrar a lista de cidades, o app consulta a API pública do IBGE enviando apenas a sigla do estado, sem nenhum dado seu.',
          'Esses fornecedores podem armazenar dados fora do Brasil, com as salvaguardas previstas na LGPD. Também podemos compartilhar dados com autoridades quando houver obrigação legal ou ordem judicial.',
          'Não vendemos seus dados pessoais.',
        ],
      },
      {
        title: '7. Segurança e moderação',
        body: [
          'Usamos regras de acesso no banco de dados, links temporários para mídia privada, verificação de imagens sensíveis feita no seu próprio aparelho (a imagem não é enviada a terceiros para essa análise) e registros de denúncia e bloqueio.',
          'Nenhum sistema é totalmente imune a falhas. Não compartilhe documentos, endereço, dados bancários, senhas ou informações sensíveis com pessoas desconhecidas.',
        ],
      },
      {
        title: '8. Menores de idade',
        body: [
          'O ZoneChat é proibido para menores de 18 anos. Não coletamos intencionalmente dados de menores. Se identificarmos uma conta de menor, ela será encerrada e os dados apagados, salvo o que for necessário guardar por obrigação legal.',
          'Se você souber de um menor usando o app, denuncie no próprio chat ou escreva para contato@zonechat.com.br.',
        ],
      },
      {
        title: '9. Seus direitos',
        body: [
          'Pela LGPD você pode pedir: confirmação e acesso aos seus dados, correção, anonimização ou exclusão, portabilidade, informação sobre compartilhamento e revogação do consentimento.',
          'Você também pode, no próprio app, sair da Sala +18, esconder sua cidade, desativar notificações e editar seu perfil a qualquer momento.',
          'Para exercer seus direitos ou tirar dúvidas, escreva para contato@zonechat.com.br. Responderemos em até 15 dias.',
        ],
      },
      {
        title: '10. Alterações nesta política',
        body: [
          'Podemos atualizar esta Política para refletir mudanças no produto ou na lei. A data da última atualização fica no topo desta página e mudanças relevantes serão avisadas no app.',
        ],
      },
    ],
  },
  '/termos-de-uso': {
    title: 'Termos de Uso | ZoneChat',
    description: 'Termos de Uso do ZoneChat: regras de convivência, conteúdo +18 com consentimento, denúncias e banimentos.',
    eyebrow: 'Regras do app',
    heading: 'Termos de Uso',
    icon: FileText,
    sections: [
      {
        title: '1. Aceitação dos termos',
        body: [
          'Ao acessar ou usar o ZoneChat, você concorda com estes Termos de Uso e com a Política de Privacidade. Se não concordar, não use o app.',
        ],
      },
      {
        title: '2. Idade mínima',
        body: [
          'O ZoneChat é exclusivo para pessoas com 18 anos ou mais. Ao entrar, você declara ter pelo menos 18 anos e informa sua data de nascimento verdadeira quando ela for pedida.',
          'Informar idade falsa viola estes Termos. Podemos suspender ou encerrar contas quando houver indício de uso por menores.',
        ],
      },
      {
        title: '3. Conta e acesso',
        body: [
          'Você pode entrar com e-mail, Google ou como convidado. Você é responsável pela segurança da sua conta e por tudo o que acontece nela.',
          'Contas de convidado ficam ligadas ao navegador e podem ser perdidas se você limpar os dados, trocar de aparelho ou ficar 15 dias sem usar. Para não perder conversas e compras, crie uma conta com e-mail.',
        ],
      },
      {
        title: '4. Mural, chat e Sala +18',
        body: [
          'O mural mostra posts da sua cidade, do seu estado e do Brasil. Os posts expiram automaticamente e as mensagens do chat são apagadas após 48 horas.',
          'A Sala +18 é opcional e mostra pessoas maiores de 18 anos que estão online e escolheram aparecer nela. Conversas iniciadas pela Sala +18 começam em modo adulto porque as duas pessoas optaram por estar lá. Qualquer pessoa pode sair da conversa, bloquear ou denunciar a qualquer momento.',
          'Não garantimos que haverá pessoas online na sua cidade ou na Sala +18 a qualquer hora.',
        ],
      },
      {
        title: '5. Regras de convivência',
        body: [
          'É proibido: qualquer envolvimento de menores de idade; assédio, ameaça ou insistência depois de uma recusa; discurso de ódio; golpes e spam; divulgar dados pessoais ou imagens íntimas de terceiros sem consentimento; e qualquer conteúdo ilegal.',
          'É proibido usar o ZoneChat para vender ou anunciar conteúdo sexual, oferecer programas ou serviços sexuais, ou pedir Pix, dinheiro ou presentes a outros usuários.',
          'Conteúdo adulto só é permitido entre maiores de 18 anos, em conversas privadas com consentimento das duas pessoas ou em posts marcados como +18. Convidados não podem enviar fotos ou vídeos em conversas +18.',
        ],
      },
      {
        title: '6. Conteúdo do usuário',
        body: [
          'Você é responsável por tudo o que envia: posts, mensagens, imagens, vídeos, áudios, apelido e fotos de perfil. Ao publicar no mural, você autoriza a exibição desse conteúdo no app enquanto ele estiver no ar.',
          'Podemos remover conteúdo, limitar recursos ou encerrar contas em caso de violação destes Termos, denúncia, risco legal ou necessidade de segurança.',
        ],
      },
      {
        title: '7. Recursos gratuitos e pagos',
        body: [
          'O uso básico é gratuito. Contas grátis podem abrir até 5 conversas novas sem resposta por dia e postar no mural da própria cidade e do Brasil.',
          'Passe Premium (24 horas ou 7 dias): conversas novas ilimitadas, destaque acima dos perfis grátis na Sala +18, ver quem visitou seu perfil, postar em outras cidades e posts com duração maior. Destaque de perfil (30 minutos): seu perfil em primeiro lugar na Sala +18 e na faixa de destaque do mural.',
          'Os pagamentos são processados pelo Mercado Pago e os benefícios são liberados após a aprovação. Não há assinatura nem renovação automática. Os passes cobram apenas visibilidade e limites de uso; o ZoneChat não vende conteúdo de outros usuários.',
          'Por serem serviços digitais de uso imediato, os benefícios começam a valer assim que o pagamento é aprovado. Se houver cobrança indevida ou o benefício não for liberado, fale com contato@zonechat.com.br e analisaremos o reembolso conforme o Código de Defesa do Consumidor.',
          'Contas banidas por violar estes Termos perdem os benefícios ativos, sem reembolso.',
        ],
      },
      {
        title: '8. Moderação e denúncias',
        body: [
          'Você pode bloquear usuários e denunciar perfis, posts, mensagens e conversas. As denúncias são analisadas e podem resultar em remoção de conteúdo, suspensão temporária ou banimento.',
          'Podemos agir sem aviso prévio quando necessário para proteger usuários, cumprir a lei ou preservar o serviço, e colaborar com autoridades quando houver obrigação legal.',
        ],
      },
      {
        title: '9. Limitação de responsabilidade',
        body: [
          'O ZoneChat é fornecido como está. O serviço pode ficar instável ou fora do ar e não garantimos que todas as interações serão seguras ou que você encontrará pessoas em todas as regiões.',
          'Use bom senso ao conversar com desconhecidos e ao marcar encontros. Não envie dinheiro, documentos, senhas ou informações sensíveis.',
        ],
      },
      {
        title: '10. Alterações e contato',
        body: [
          'Podemos atualizar estes Termos. A data da última atualização fica no topo desta página e mudanças relevantes serão avisadas no app.',
          'Dúvidas sobre estes Termos, privacidade ou segurança: contato@zonechat.com.br.',
        ],
      },
    ],
  },
}

export function getLegalPage(pathname) {
  return pages[pathname] || null
}

export default function LegalPage({ page }) {
  const Icon = page.icon

  useEffect(() => {
    document.title = page.title

    const description = document.head.querySelector('meta[name="description"]') || document.createElement('meta')
    description.setAttribute('name', 'description')
    description.setAttribute('content', page.description)
    if (!description.parentNode) document.head.appendChild(description)

    const canonical = document.head.querySelector('link[rel="canonical"]') || document.createElement('link')
    canonical.rel = 'canonical'
    canonical.href = `https://www.zonechat.com.br${window.location.pathname}`
    if (!canonical.parentNode) document.head.appendChild(canonical)
  }, [page])

  return (
    <main className="legal-page">
      <header className="legal-nav">
        <a href="/" className="landing-brand" aria-label="Voltar para o ZoneChat">
          <span className="landing-brand__mark"><MapPin size={17} /></span>
          <span>ZoneChat</span>
        </a>
        <a href="/" className="legal-back">
          <ArrowLeft size={16} />
          Voltar
        </a>
      </header>

      <section className="legal-hero">
        <div className="legal-hero__icon">
          <Icon size={24} />
        </div>
        <p>{page.eyebrow}</p>
        <h1>{page.heading}</h1>
        <span>Última atualização: {updatedAt}</span>
      </section>

      <section className="legal-content">
        {page.sections.map(section => (
          <article key={section.title} className="legal-section">
            <h2>{section.title}</h2>
            {section.body.map(paragraph => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </article>
        ))}
      </section>

      <footer className="landing-footer legal-footer">
        <span>ZoneChat</span>
        <a href="/politica-de-privacidade">Política de Privacidade</a>
        <a href="/termos-de-uso">Termos de Uso</a>
        <a href="/">Entrar no app</a>
      </footer>
    </main>
  )
}
