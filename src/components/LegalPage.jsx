import { useEffect } from 'react'
import { ArrowLeft, FileText, MapPin, Shield } from 'lucide-react'

const updatedAt = '21 de abril de 2026'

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
          'O ZoneChat é um app de chat online baseado em regiões no mapa. A proposta é permitir conversas por áreas selecionadas, sem exibir sua localização exata em formato de pin individual.',
          'Esta Política explica quais dados tratamos, por que tratamos esses dados e quais escolhas você tem ao usar o ZoneChat.',
        ],
      },
      {
        title: '2. Dados que podemos coletar',
        body: [
          'Podemos coletar dados de conta, como e-mail, identificador de usuário, nome de usuário, avatar, cor do avatar, gênero informado no onboarding e status de convidado.',
          'Também tratamos dados de uso do app, como zona selecionada no mapa, grupos criados ou acessados, mensagens enviadas, mídia enviada, denúncias, bloqueios e registros técnicos necessários para segurança e funcionamento.',
          'Quando você usa recursos pagos, o pagamento é processado pelo Mercado Pago. O ZoneChat pode receber status do pagamento, identificador do pedido e validade do passe premium, mas não armazena os dados completos do cartão.',
        ],
      },
      {
        title: '3. Localização e áreas no mapa',
        body: [
          'O ZoneChat não precisa mostrar sua localização exata para outros usuários. O app trabalha com áreas retangulares selecionadas no mapa e com indicadores agregados de atividade.',
          'Mesmo assim, a área selecionada pode revelar contexto aproximado sobre onde você deseja conversar. Evite selecionar áreas que exponham sua casa, rotina ou locais sensíveis.',
        ],
      },
      {
        title: '4. Como usamos os dados',
        body: [
          'Usamos os dados para autenticar usuários, exibir pessoas e grupos com áreas compatíveis, entregar mensagens, permitir convites, aplicar limites de zona e grupo, liberar recursos premium, combater abuso e melhorar a experiência do app.',
          'Também podemos usar dados agregados para mostrar atividade regional no mapa sem identificar usuários individualmente.',
        ],
      },
      {
        title: '5. Compartilhamento com terceiros',
        body: [
          'Usamos fornecedores necessários para operar o app, como Supabase para autenticação, banco de dados, storage e realtime, Vercel para hospedagem, Mercado Pago para pagamentos e Google quando você escolhe entrar com Google.',
          'Esses serviços tratam dados conforme suas próprias políticas e apenas dentro do necessário para autenticação, infraestrutura, pagamento, segurança e entrega do app.',
        ],
      },
      {
        title: '6. Mensagens, mídia e retenção',
        body: [
          'Mensagens, imagens, vídeos e áudios podem ser armazenados para entregar o chat e permitir moderação quando houver denúncia.',
          'O app foi desenhado para conversas temporárias e pode apagar mensagens antigas conforme regras internas, rotinas automáticas ou necessidade operacional. Denúncias e bloqueios podem ser mantidos por mais tempo para segurança.',
        ],
      },
      {
        title: '7. Segurança e moderação',
        body: [
          'Aplicamos controles técnicos como autenticação, regras de acesso, URLs assinadas para mídia privada e registros de denúncia/bloqueio.',
          'Nenhum sistema é totalmente imune a falhas. Não compartilhe documentos, endereço, dados bancários, senhas, imagens íntimas ou informações sensíveis com pessoas desconhecidas.',
        ],
      },
      {
        title: '8. Seus direitos',
        body: [
          'Você pode solicitar acesso, correção, exclusão ou informações sobre o tratamento dos seus dados, conforme a legislação aplicável, incluindo a LGPD.',
          'Para pedidos de privacidade, entre em contato pelo e-mail: contato@zonechat.com.br.',
        ],
      },
      {
        title: '9. Alterações nesta política',
        body: [
          'Podemos atualizar esta Política de Privacidade para refletir mudanças no produto, obrigações legais ou melhorias de segurança. A versão mais recente ficará disponível nesta página.',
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
          'Ao acessar ou usar o ZoneChat, você concorda com estes Termos de Uso e com a Política de Privacidade.',
          'Se você não concordar com estes termos, não use o app.',
        ],
      },
      {
        title: '2. Idade mínima',
        body: [
          'O ZoneChat é destinado a pessoas com 18 anos ou mais. Ao continuar, você declara ter pelo menos 18 anos.',
          'Podemos restringir, suspender ou encerrar contas quando houver indício de uso por menores de idade.',
        ],
      },
      {
        title: '3. Conta e acesso',
        body: [
          'Você pode usar e-mail, Google ou acesso convidado, quando disponível. Você é responsável por manter sua conta segura e por tudo que acontece nela.',
          'Contas convidadas podem perder acesso a dados caso o dispositivo, sessão ou navegador seja alterado.',
        ],
      },
      {
        title: '4. Uso permitido',
        body: [
          'Você pode usar o ZoneChat para conversar com outras pessoas, criar ou participar de grupos regionais e explorar áreas no mapa de forma respeitosa e legal.',
          'Você não pode usar o app para assédio, ameaça, discurso de ódio, golpe, spam, exploração sexual, divulgação de dados pessoais de terceiros, conteúdo ilegal ou qualquer conduta que coloque outros usuários em risco.',
        ],
      },
      {
        title: '5. Conteúdo do usuário',
        body: [
          'Você é responsável por mensagens, imagens, vídeos, áudios, nomes, avatares e grupos que criar ou enviar.',
          'Podemos remover conteúdo, limitar recursos, bloquear acesso ou encerrar contas em casos de violação destes Termos, denúncia, risco legal, abuso ou necessidade de segurança.',
        ],
      },
      {
        title: '6. Zonas, grupos e disponibilidade',
        body: [
          'O ZoneChat usa áreas no mapa para aproximar pessoas e grupos. A disponibilidade de usuários depende de atividade real, sobreposição de áreas, limites técnicos e regras do app.',
          'Zonas e grupos podem ter tamanho mínimo, tamanho máximo, tempo de expiração, limite de troca e regras diferentes para usuários grátis e premium.',
        ],
      },
      {
        title: '7. Recursos pagos',
        body: [
          'O ZoneChat pode oferecer passes premium temporários, como aumento de limites, criação de mais grupos ou troca antecipada de zona.',
          'Pagamentos são processados pelo Mercado Pago. A liberação do premium depende da aprovação do pagamento. Valores, duração e benefícios podem mudar com o tempo, mas compras já confirmadas serão respeitadas pelo período contratado.',
        ],
      },
      {
        title: '8. Moderação e denúncias',
        body: [
          'Você pode bloquear usuários e denunciar conversas, grupos ou mensagens. Denúncias podem ser analisadas para segurança da comunidade.',
          'O ZoneChat pode agir contra abuso mesmo sem aviso prévio quando necessário para proteger usuários, cumprir a lei ou preservar o serviço.',
        ],
      },
      {
        title: '9. Limitação de responsabilidade',
        body: [
          'O ZoneChat é fornecido como está. Não garantimos que você encontrará pessoas em todas as regiões, que o serviço ficará disponível sem interrupções ou que todas as interações serão seguras.',
          'Use bom senso ao conversar com desconhecidos. Não envie dinheiro, documentos, senhas ou informações sensíveis.',
        ],
      },
      {
        title: '10. Contato',
        body: [
          'Para dúvidas sobre estes Termos, privacidade ou segurança, entre em contato pelo e-mail: contato@zonechat.com.br.',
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
